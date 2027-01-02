import { removeFrontmatterEntryById } from '../utils/FrontmatterFields';
import { detachFromMaps } from '../services/MapMembershipService';
import { confirmWithModal } from '../modals/ui/ConfirmModal';
import { constrainImageViewport } from './utils/ImageViewport';
import { persistedMapMarkers } from './utils/PersistedMapMarkers';
import { imageMimeForPath, planImageExport } from './utils/MapImageExport';
import type { ExportPlan } from './utils/MapImageExport';
import {
    describeOverlayProperties,
    parseGeoJsonText,
    parseGpxRoot,
    toOverlayPathList,
    type OverlayPopupInfo,
} from './utils/OverlayParsing';
// Use global L object that's set in main.ts: (window as any).L = L
// Leaflet base styles are maintained in styles.css so Obsidian can lint authored CSS.
import * as L from 'leaflet';
import { Component, EventRef, MarkdownPostProcessorContext, Notice, TFile } from 'obsidian';
import type StorytellerSuitePlugin from '../main';
import type { BlockParameters, LeafletRendererOptions, LocationPinHighlight, MarkerDefinition, TileMetadata } from './types';
import { extractLinkPath, parseMarkerString } from './utils/parser';
import { RasterCoords } from './utils/RasterCoords';
import { EntityMarkerDiscovery } from './EntityMarkerDiscovery';
import { MapEntityRenderer } from './MapEntityRenderer';
import { ObsidianTileLayer } from './ObsidianTileLayer';
import { createInkLayer } from './ink/InkLayer';
import type { InkLayer, InkLeafletNamespace as InkLayerLeafletNamespace } from './ink/InkLayer';
import { InkLegend } from './ink/InkLegend';
import { defaultInkDoc } from './ink/model';
import { buildInkExportSvg } from './ink/exportSvg';
import type { InkDoc, InkItem } from './ink/model';
import { ObsidianInkHost, findLocation, openLocationNote } from './ink/obsidian/ObsidianInkHost';
import {
    chooseSvgRenderMode,
    createNormalizedSvgElement,
    getSvgSourceInfoFromText,
    isSvgPath,
    type SvgSourceInfo,
} from '../utils/SvgImageUtils';
import { t } from '../i18n/strings';

/** Leaflet internal tile-layer APIs not exposed in the public type declarations. */
interface LeafletInternalLayer {
    _url?: string;
    getTileUrl?: (coords: unknown) => string;
    _resetView?: () => void;
    _update?: () => void;
    redraw?: () => void;
    getContainer?: () => HTMLElement | undefined;
}

/** L extended with undocumented overlay factories. */
interface LeafletWithExtras {
    svgOverlay?: (
        el: SVGElement,
        bounds: L.LatLngBoundsExpression,
        options?: L.ImageOverlayOptions
    ) => L.ImageOverlay;
}

/**
 * Core Leaflet Map Renderer
 *
 * Handles rendering and managing Leaflet maps for both:
 * - Image-based maps (fantasy worlds, building layouts)
 * - Real-world maps (OpenStreetMap)
 * 
 * Implements Component interface for proper lifecycle management following javalent-obsidian-leaflet pattern
 */
export class LeafletRenderer extends Component {
    public containerEl: HTMLElement;
    private map: L.Map | null = null;
    private markers: Map<string, L.Marker> = new Map();
    private layers: Map<string, L.LayerGroup> = new Map();
    private imageOverlay: L.ImageOverlay | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private intersectionObserver: IntersectionObserver | null = null;
    private isInitialized: boolean = false;
    private initializationPromise: Promise<void> | null = null;
    private mapEntityRenderer: MapEntityRenderer | null = null;
    private imageWidth: number = 0;
    private imageHeight: number = 0;
    private imageBounds: L.LatLngBounds | null = null;
    private wheelHandler: ((e: WheelEvent) => void) | null = null;
    private hasRenderedTiles: boolean = false;
    /** Vault path of the source image; set for image maps, null for tile maps. */
    private baseImagePath: string | null = null;
    /** Colour and label per marker, kept for image export. */
    private markerExportMeta = new WeakMap<L.Marker, { color: string; label: string }>();
    private gridLayer: L.LayerGroup | null = null;
    private inkLayer: InkLayer | null = null;
    private inkLegend: InkLegend | null = null;
    private workspaceResizeRef: EventRef | null = null;
    /** Set by onunload. A disposed renderer never creates a map again, even if an init await is still pending. */
    private disposed = false;

    constructor(
        private plugin: StorytellerSuitePlugin,
        container: HTMLElement,
        private params: BlockParameters,
        private ctx: MarkdownPostProcessorContext,
        private options: LeafletRendererOptions = {}
    ) {
        super();
        this.containerEl = container;
        
        // Setup ResizeObserver to watch for container size changes
        this.setupResizeObserver();
        
        // Setup IntersectionObserver to detect when map becomes visible
        // This is critical for ensuring tiles render when scrolling into view
        this.setupIntersectionObserver();
    }

    /**
     * Initialize the map
     * Waits for container to have dimensions before creating the map
     */
    async initialize(): Promise<void> {
        // If already initializing, return the existing promise
        if (this.initializationPromise) {
            return this.initializationPromise;
        }

        // If already initialized, return immediately
        if (this.isInitialized) {
            return;
        }

        this.initializationPromise = this.doInitialize();
        return this.initializationPromise;
    }

    /** Throws if the renderer was unloaded while an async init step was pending. */
    private assertLive(): void {
        if (this.disposed) throw new Error(t('rendererMapWasUnloadedDuringInitialization'));
    }

    /**
     * Internal initialization method
     */
    private async doInitialize(): Promise<void> {
        this.assertLive();
        // Wait for container to have computed dimensions
        await this.waitForContainerDimensions();
        this.assertLive();

        // Create map based on type
        // Default to 'image' if type is not specified but image param exists
        const mapType = this.params.type || (this.params.image ? 'image' : 'real');

        if (mapType === 'image') {
            await this.initializeImageMap();
        } else {
            await this.initializeRealMap();
        }
        this.assertLive();

        // Add markers
        await this.addMarkers();
        this.assertLive();

        // Add layers (GeoJSON, GPX, overlays)
        await this.addLayers();
        this.assertLive();
        this.addBoardGrid();
        this.addInk();

        // Initialize MapEntityRenderer for location and entity rendering
        if (this.map) {
            const mapId = this.params.mapId || this.params.id;
            if (mapId) {
                this.mapEntityRenderer = new MapEntityRenderer(this.map, this.plugin, mapId, this.options);
                // Render locations and entities bound to this map
                await this.mapEntityRenderer.renderLocationsForMap(mapId);
                await this.mapEntityRenderer.renderPortalMarkers(mapId);
                await this.mapEntityRenderer.renderEntitiesForMap(mapId);
            }
        }

        // Note: fitBounds is already called in initializeImageMap/initializeRealMap
        // Note: restoreSavedViewState is called BEFORE default positioning in each init method

        this.isInitialized = true;

        // Set up position saving for inline maps
        this.setupPositionSaving();
    }

    /**
     * Wait for container to have computed dimensions
     * This ensures Leaflet initializes with proper dimensions
     * Times out after 5 seconds to prevent infinite waiting
     */
    private async waitForContainerDimensions(): Promise<void> {
        return new Promise((resolve) => {
            const startTime = Date.now();
            const timeout = 5000; // 5 second timeout
            
            const checkDimensions = () => {
                let rect = this.containerEl.getBoundingClientRect();
                let hasDimensions = rect.width > 0 && rect.height > 0;

                // CRITICAL FIX: If container has no dimensions, force them explicitly
                // This handles cases where the container uses percentage sizing or flex
                // but the parent hasn't been laid out yet
                if (!hasDimensions) {
                    // Check if parent has dimensions we can use
                    const parent = this.containerEl.parentElement;
                    if (parent) {
                        const parentRect = parent.getBoundingClientRect();
                        if (parentRect.width > 0 && parentRect.height > 0) {
                            // Force explicit pixel dimensions based on parent
                            this.containerEl.setCssStyles({ width: `${parentRect.width}px` });
                            this.containerEl.setCssStyles({ height: `${parentRect.height}px` });
                            
                            resolve();
                            return;
                        }
                    }
                }

                if (hasDimensions) {
                    
                    resolve();
                } else if (Date.now() - startTime > timeout) {
                    // Timeout - force explicit dimensions as fallback
                    
                    // Set explicit pixel dimensions - not percentages!
                    this.containerEl.setCssStyles({ width: '800px' });
                    this.containerEl.setCssStyles({ height: '500px' });
                    this.containerEl.setCssStyles({ minHeight: '500px' });
                    this.containerEl.setCssStyles({ minWidth: '800px' });
                    resolve();
                } else {
                    // Use requestAnimationFrame to wait for next layout cycle
                    window.requestAnimationFrame(checkDimensions);
                }
            };

            // Start checking on next frame
            window.requestAnimationFrame(checkDimensions);
        });
    }

    /**
     * Setup ResizeObserver to watch for container size changes
     * Also listens to Obsidian workspace resize events as fallback
     * Note: MapView also has a ResizeObserver, so we use a flag to prevent conflicts
     */
    private setupResizeObserver(): void {
        if (typeof ResizeObserver === 'undefined') {
            // Fallback for environments without ResizeObserver
            return;
        }

        let resizeTimeout: number | null = null;
        let lastWidth = 0;
        let lastHeight = 0;

        const handleResize = () => {
            if (!this.map || !this.isInitialized) return;
            
            // Use requestAnimationFrame to ensure DOM has updated
            window.requestAnimationFrame(() => {
                if (!this.map || !this.isInitialized) return;
                
                const rect = this.containerEl.getBoundingClientRect();
                const { width, height } = rect;
                
                // Only react to actual size changes
                if (width === lastWidth && height === lastHeight) return;
                
                lastWidth = width;
                lastHeight = height;

                // Debounce to prevent rapid fire during animations
                if (resizeTimeout) {
                    window.clearTimeout(resizeTimeout);
                }
                resizeTimeout = window.setTimeout(() => {
                    this.invalidateSizeWithTileRefresh();
                }, 150);
            });
        };

        this.resizeObserver = new ResizeObserver((entries) => {
            handleResize();
        });

        this.resizeObserver.observe(this.containerEl);

        // CRITICAL FIX: Also listen to Obsidian workspace resize events
        // This catches sidebar open/close events that ResizeObserver might miss
        // Kept so onunload can remove it; onunload does not run Component cleanup.
        this.workspaceResizeRef = this.plugin.app.workspace.on('resize', () => {
            // Delay slightly to let Obsidian finish its layout update
            window.setTimeout(() => {
                handleResize();
            }, 100);
        });
        this.registerEvent(this.workspaceResizeRef);
    }

    /**
     * Setup IntersectionObserver to detect when map becomes visible
     * This ensures tiles render properly when the map scrolls into view
     * or when the container becomes visible after being hidden
     */
    private setupIntersectionObserver(): void {
        if (typeof IntersectionObserver === 'undefined') {
            return;
        }

        this.intersectionObserver = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (entry.isIntersecting && this.map && this.isInitialized) {
                    
                    // Force tiles to render when map becomes visible
                    this.forceTileRefresh();
                }
            }
        }, {
            // Trigger when any part of the map is visible
            threshold: [0, 0.1, 0.5, 1.0],
            // Use root margin to detect slightly before visible
            rootMargin: '50px'
        });

        this.intersectionObserver.observe(this.containerEl);
    }

    /**
     * Verify that tiles are actually visible in the DOM
     * Checks if tile containers exist and have loaded tile images
     * @returns true if tiles are visible, false otherwise
     */
    private verifyTilesVisible(): boolean {
        if (!this.map) return false;

        let hasVisibleTiles = false;
        let loadedTiles = 0;

        this.map.eachLayer((layer: L.Layer) => {
            const tl = layer as unknown as LeafletInternalLayer;
            if (tl._url || tl.getTileUrl || layer instanceof L.TileLayer) {
                const container = tl.getContainer?.();
                if (container) {
                    // Check tile container visibility
                    const containerVisible =
                        container.style.opacity !== '0' &&
                        container.style.visibility !== 'hidden' &&
                        container.style.display !== 'none';

                    if (containerVisible) {
                        const tiles = container.querySelectorAll('img');

                        // Count tiles that are loaded (have src and complete, or are visible)
                        tiles.forEach((tile: HTMLImageElement) => {
                            const tileVisible =
                                tile.style.opacity !== '0' &&
                                tile.style.visibility !== 'hidden' &&
                                tile.style.display !== 'none';

                            if (tileVisible && (tile.complete || tile.src)) {
                                loadedTiles++;
                            }
                        });

                        hasVisibleTiles = hasVisibleTiles || (tiles.length > 0 && loadedTiles > 0);
                    }
                }
            }
        });

        // Also check tile pane visibility
        const tilePane = this.map.getPane('tilePane');
        const paneVisible = tilePane && 
            tilePane.style.opacity !== '0' &&
            tilePane.style.visibility !== 'hidden' &&
            tilePane.style.display !== 'none';

        const verified = hasVisibleTiles && paneVisible;
        
        
        return verified;
    }

    /**
     * Retry tile refresh with exponential backoff
     * @param attempt Current attempt number (1-based)
     * @param maxAttempts Maximum number of attempts (default: 3)
     */
    private retryTileRefresh(attempt: number = 1, maxAttempts: number = 3): void {
        if (!this.map || attempt > maxAttempts) {
            
            return;
        }

        const delay = Math.pow(2, attempt - 1) * 100; // 100ms, 200ms, 400ms
        

        window.setTimeout(() => {
            if (!this.map) return;

            // Perform the refresh
            this.performTileRefresh();

            // Verify after a short delay to allow tiles to load
            window.setTimeout(() => {
                if (!this.map) return;

                if (this.verifyTilesVisible()) {
                    // Tiles are visible, mark as rendered
                    this.hasRenderedTiles = true;
                    
                } else {
                    // Tiles still not visible, retry
                    this.retryTileRefresh(attempt + 1, maxAttempts);
                }
            }, 200);
        }, delay);
    }

    /**
     * Perform the actual tile refresh operations
     * Separated from forceTileRefresh() to allow reuse in retry logic
     */
    private performTileRefresh(): void {
        if (!this.map) return;

        // Step 1: Invalidate the map size to recalculate dimensions
        this.map.invalidateSize({ animate: false });
        if (this.isInitialized) this.updateImageViewport();

        // Step 2: Force all tile layers to update and be visible
        this.map.eachLayer((layer: L.Layer) => {
            const tl = layer as unknown as LeafletInternalLayer;
            if (tl._url || tl.getTileUrl || layer instanceof L.TileLayer) {
                // Force the tile layer to recalculate visible tiles
                if (tl._resetView) {
                    tl._resetView();
                }
                if (tl._update) {
                    tl._update();
                }
                if (tl.redraw) {
                    tl.redraw();
                }

                // Force visibility on tile container
                const container = tl.getContainer?.();
                if (container) {
                    container.setCssStyles({ opacity: '1' });
                    container.setCssStyles({ visibility: 'visible' });
                    container.setCssStyles({ display: 'block' });

                    // Force visibility on all tile images
                    const tiles = container.querySelectorAll('img');
                    tiles.forEach((tile: HTMLElement) => {
                        tile.setCssStyles({ opacity: '1' });
                        tile.setCssStyles({ visibility: 'visible' });
                        tile.setCssStyles({ display: 'block' });
                    });
                }
            }
        });

        // Step 3: Force tile pane visibility
        const tilePane = this.map.getPane('tilePane');
        if (tilePane) {
            tilePane.setCssStyles({ opacity: '1' });
            tilePane.setCssStyles({ visibility: 'visible' });
            tilePane.setCssStyles({ display: 'block' });
        }

        // Step 4: Fire Leaflet events to trigger tile loading
        // Use proper Leaflet events instead of micro-zoom hack
        this.map.fire('viewreset');
        this.map.fire('moveend');
        this.map.fire('zoomend');
    }

    /**
     * Force tile layers to refresh and render
     * This is the key fix for tiles not rendering until zoom
     * Now waits for map readiness and verifies tiles are actually visible
     */
    private forceTileRefresh(): void {
        if (!this.map) return;

        // Don't proceed if we've already verified tiles are rendered
        if (this.hasRenderedTiles && this.verifyTilesVisible()) {
            
            return;
        }

        

        // Wait for map to be ready before attempting refresh
        this.map.whenReady(() => {
            if (!this.map) return;

            // Verify map has valid dimensions
            const mapSize = this.map.getSize();
            if (mapSize.x === 0 || mapSize.y === 0) {
                
                // Wait a bit and retry
                window.setTimeout(() => {
                    this.forceTileRefresh();
                }, 100);
                return;
            }

            // Perform the refresh
            this.performTileRefresh();

            // Verify tiles are visible after a short delay to allow loading
            window.setTimeout(() => {
                if (!this.map) return;

                if (this.verifyTilesVisible()) {
                    // Tiles are visible, mark as rendered
                    this.hasRenderedTiles = true;
                    
                } else {
                    // Tiles not visible yet, start retry logic
                    
                    this.hasRenderedTiles = false; // Reset flag to allow retry
                    this.retryTileRefresh(1, 3);
                }
            }, 200);
        });
    }

    /**
     * Ensure the map has non-zero dimensions before proceeding
     * This is CRITICAL for tile loading - Leaflet won't request tiles if size is 0x0
     */
    private async ensureMapHasDimensions(): Promise<void> {
        if (!this.map) return;

        const maxAttempts = 100; // 2 seconds max (100 * 20ms)
        let attempts = 0;

        while (attempts < maxAttempts) {
            if (this.disposed || !this.map) return;
            const size = this.map.getSize();
            
            if (size.x > 0 && size.y > 0) {
                
                return;
            }

            // Try to force dimensions on the container
            const rect = this.containerEl.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                // Container has dimensions but map doesn't see them - force invalidate
                this.containerEl.setCssStyles({ width: `${rect.width}px` });
                this.containerEl.setCssStyles({ height: `${rect.height}px` });
                this.map.invalidateSize({ animate: false });
                if (this.isInitialized) this.updateImageViewport();
                
                const newSize = this.map.getSize();
                if (newSize.x > 0 && newSize.y > 0) {
                    
                    return;
                }
            }

            // Check parent container
            const parent = this.containerEl.parentElement;
            if (parent) {
                const parentRect = parent.getBoundingClientRect();
                if (parentRect.width > 0 && parentRect.height > 0) {
                    // Force container to use parent dimensions
                    this.containerEl.setCssStyles({ width: `${parentRect.width}px` });
                    this.containerEl.setCssStyles({ height: `${parentRect.height}px` });
                    this.map.invalidateSize({ animate: false });
                    if (this.isInitialized) this.updateImageViewport();
                    
                    const newSize = this.map.getSize();
                    if (newSize.x > 0 && newSize.y > 0) {
                        
                        return;
                    }
                }
            }

            // Wait and retry
            await new Promise(resolve => window.setTimeout(resolve, 20));
            attempts++;
        }

        // Last resort: force explicit dimensions
        
        this.containerEl.setCssStyles({ width: '800px' });
        this.containerEl.setCssStyles({ height: '600px' });
        this.map.invalidateSize({ animate: false });
        if (this.isInitialized) this.updateImageViewport();
    }

    /**
     * Initialize an image-based map
     * 
     * Based on official Leaflet CRS.Simple tutorial:
     * https://leafletjs.com/examples/crs-simple/crs-simple.html
     * 
     * Key principles:
     * 1. CRS.Simple uses [y, x] coordinates (like [lat, lng])
     * 2. At zoom 0, 1 map unit = 1 pixel
     * 3. For large images, use negative minZoom to zoom out
     * 4. Image bounds [[0,0], [height, width]] puts origin at top-left
     * 5. fitBounds() centers the image and calculates proper zoom
     */
    /**
     * Initialize image-based map
     * Automatically detects if tiles exist and uses appropriate rendering method
     */
    private async initializeImageMap(): Promise<void> {
        if (!this.params.image) {
            throw new Error(t('rendererImageParameterRequiredForImage'));
        }

        
        

        // Resolve image path
        const imagePath = extractLinkPath(this.params.image);
        
        
        const imageFile = this.plugin.app.metadataCache.getFirstLinkpathDest(
            imagePath,
            this.ctx.sourcePath
        );

        if (!imageFile) {
            // Try to find the file directly by path as fallback
            const directFile = this.plugin.app.vault.getAbstractFileByPath(imagePath);
            if (directFile instanceof TFile) {
                
                await this.initializeImageMapWithPath(directFile.path);
                return;
            }
            
            
            
            throw new Error(t('rendererImageNotFoundCheckThat', imagePath));
        }

        
        await this.initializeImageMapWithPath(imageFile.path);
    }

    /**
     * Initialize image map with a resolved file path
     * Separated to allow direct path initialization as fallback
     * For map images, tiles are required - will generate if missing
     */
    private async initializeImageMapWithPath(imagePath: string): Promise<void> {
        this.baseImagePath = imagePath;
        try {
            if (isSvgPath(imagePath)) {
                const svgText = await this.plugin.app.vault.adapter.read(imagePath);
                const svgInfo = getSvgSourceInfoFromText(svgText);
                const svgMode = chooseSvgRenderMode(svgInfo);

                

                if (svgMode === 'overlay') {
                    await this.initializeSvgOverlayMap(svgText, svgInfo);
                    return;
                }
            }

            // Check if tiles exist for this image
            let tileInfo = await this.checkForTiles(imagePath);
            this.assertLive();

            if (tileInfo) {
                // Tiles found - use tile-based rendering
                
                await this.initializeTiledMap(imagePath, tileInfo);
            } else {
                // No tiles found - generate them first (map images require tiles)
                
                new Notice(t('rendererGeneratingTilesForMapImage'));
                
                try {
                    // Force generate tiles and wait for completion
                    await this.plugin.forceGenerateTilesForMap(imagePath);
                    
                    // Re-check for tiles after generation
                    tileInfo = await this.checkForTiles(imagePath);
                    
                    if (tileInfo) {
                        
                        await this.initializeTiledMap(imagePath, tileInfo);
                    } else {
                        throw new Error(t('rendererTileGenerationCompletedButTiles'));
                    }
                } catch (tileError) {

                    throw new Error(t('rendererFailedToGenerateRequiredTiles', tileError instanceof Error ? tileError.message : String(tileError)));
                }
            }
        } catch (error) {

            // Don't fallback to standard image overlay - map images must use tiles
            throw new Error(t('rendererFailedToInitializeMap', error instanceof Error ? error.message : String(error)));
        }
    }

    private async initializeSvgOverlayMap(
        svgText: string,
        svgInfo: SvgSourceInfo
    ): Promise<void> {
        this.imageWidth = svgInfo.width;
        this.imageHeight = svgInfo.height;

        this.map = L.map(this.containerEl, {
            zoomSnap: 0,
            zoomDelta: 0.25,
            scrollWheelZoom: true,
            zoomAnimation: true,
            attributionControl: false,
            zoomControl: true,
            crs: L.CRS.Simple
        });
        this.labelZoomButtons();

        const rc = new RasterCoords(this.map, svgInfo.width, svgInfo.height);
        rc.setup();

        const minZoom = -10;
        const maxZoom = rc.getMaxZoom() + 3;
        this.map.setMinZoom(minZoom);
        this.map.setMaxZoom(maxZoom);

        const bounds: L.LatLngBoundsExpression = [[0, 0], [svgInfo.height, svgInfo.width]];
        this.imageBounds = L.latLngBounds(bounds);

        const lExt = L as unknown as LeafletWithExtras;
        const overlayFactory = lExt.svgOverlay;
        if (typeof overlayFactory !== 'function') {
            throw new Error(t('rendererLeafletSvgOverlaySupportIs'));
        }

        const svgElement = createNormalizedSvgElement(svgText, svgInfo);
        svgElement.classList.add('storyteller-map-svg-overlay');
        this.imageOverlay = overlayFactory(svgElement, bounds, {
            interactive: false,
            className: 'storyteller-map-svg-overlay-layer'
        }).addTo(this.map);

        await new Promise(resolve => window.requestAnimationFrame(resolve));
        this.assertLive();
        this.map.invalidateSize({ animate: false });

        this.updateImageViewport();
        const restoredSavedState = this.restoreSavedViewState();
        if (!restoredSavedState) {
            this.fitToImage();
        }

        const overlayPane = this.map.getPane('overlayPane');
        if (overlayPane) {
            overlayPane.setCssStyles({ opacity: '1' });
            overlayPane.setCssStyles({ visibility: 'visible' });
        }

        this.hasRenderedTiles = true;
        
    }

    /**
     * Check if tiles exist for an image
     * @param imagePath - Vault path to image
     * @returns TileMetadata if tiles exist, null otherwise
     */
    private async checkForTiles(imagePath: string): Promise<TileMetadata | null> {
        try {
            // Calculate image hash (same algorithm as TileGenerator)
            const imageData = await this.plugin.app.vault.adapter.readBinary(imagePath);
            const hashBuffer = await crypto.subtle.digest('SHA-256', imageData);
            const hash = Array.from(new Uint8Array(hashBuffer))
                .map(b => b.toString(16).padStart(2, '0'))
                .join('')
                .substring(0, 16);

            // Check for metadata file
            const metadataPath = `StorytellerSuite/MapTiles/${hash}/metadata.json`;
            const metadataFile = this.plugin.app.vault.getAbstractFileByPath(metadataPath);

            if (metadataFile instanceof TFile) {
                const content = await this.plugin.app.vault.read(metadataFile);
                const metadata = JSON.parse(content) as TileMetadata;
                
                return metadata;
            }
        } catch {
        	// intentional
            
        }

        return null;
    }

    /**
     * Initialize map using pre-generated tiles
     * Uses L.tileLayer with ObsidianTileLayer for optimal performance
     */
    private async initializeTiledMap(
        imagePath: string,
        tileInfo: TileMetadata
    ): Promise<void> {
        this.imageWidth = tileInfo.width;
        this.imageHeight = tileInfo.height;

        // Create a custom CRS that matches how tiles were generated
        // The tile generator creates tiles where:
        // - At maxZoom, the image is at native resolution (1 pixel = 1 coordinate unit)
        // - Each lower zoom level halves the resolution
        // We need to create a CRS where tile coordinates match this scheme
        
        // Calculate the scale factor based on maxZoom
        // At maxZoom, we want 1 tile to cover tileSize pixels of the original image
        // The transformation maps pixel coordinates to the tileSize-based system Leaflet expects
        
        // TileGenerator uses 2^(zoom - maxZoom), not 2^zoom / tileSize.
        // Keep map coordinates in source-image pixels so pins and bounds align.
        const nativeScale = Math.pow(2, tileInfo.maxZoom);
        const customCRS = L.extend({}, L.CRS.Simple, {
            transformation: new L.Transformation(
                1 / nativeScale, 0, -1 / nativeScale, tileInfo.height / nativeScale
            )
        });

        // Create map with custom CRS
        this.map = L.map(this.containerEl, {
            zoomSnap: 0,
            zoomDelta: 0.25,
            scrollWheelZoom: true,
            zoomAnimation: true,
            attributionControl: false,
            zoomControl: true,
            crs: customCRS,
            minZoom: tileInfo.minZoom,
            maxZoom: tileInfo.maxZoom + 3
        });
        this.labelZoomButtons();

        // Define bounds in pixel coordinates
        // In our coordinate system: (0,0) is top-left, (width, height) is bottom-right
        const bounds: L.LatLngBoundsExpression = [[0, 0], [tileInfo.height, tileInfo.width]];
        this.imageBounds = L.latLngBounds(bounds);

        // Create and add custom tile layer
        const basePath = `StorytellerSuite/MapTiles/${tileInfo.imageHash}`;
        
        
        const tileLayer = new ObsidianTileLayer(
            this.plugin,
            tileInfo.imageHash,
            basePath,
            {
                minZoom: -Infinity,
                maxZoom: Infinity,
                minNativeZoom: tileInfo.minZoom,
                maxNativeZoom: tileInfo.maxZoom,
                tileSize: tileInfo.tileSize,
                noWrap: true,
                bounds: this.imageBounds,
                keepBuffer: 2,
                updateWhenIdle: false,
                updateWhenZooming: true
            }
        );

        
        
        // CRITICAL FIX: Don't add tile layer until container has real dimensions
        // Leaflet uses map.getSize() to determine which tiles to load
        // If size is 0x0, no tiles will be requested
        await this.ensureMapHasDimensions();
        this.assertLive();
        
        tileLayer.addTo(this.map);
        

        // Add proper Leaflet event listeners for tile loading
        let tilesLoadingStarted = false;

        // Listen for when tiles start loading
        tileLayer.on('loading', () => {
            if (!tilesLoadingStarted) {
                tilesLoadingStarted = true;
                
            }
        });

        // Listen for each individual tile load
        tileLayer.on('tileload', () => {
            // intentional
        });

        // Listen for when all visible tiles have loaded
        tileLayer.on('load', () => {
            
            // Verify tiles are actually visible before marking as rendered
            window.setTimeout(() => {
                if (this.map && this.verifyTilesVisible()) {
                    this.hasRenderedTiles = true;
                    
                }
            }, 100);
        });

        // Also listen for tile errors to help with debugging
        tileLayer.on('tileerror', () => { /* noop — errors logged by Leaflet internally */ });

        // Invalidate size to ensure Leaflet recalculates
        this.map.invalidateSize({ animate: false });

        // Try to restore saved view state BEFORE default positioning to avoid visible jump
        this.updateImageViewport();
        const restoredSavedState = this.restoreSavedViewState();

        if (!restoredSavedState) {
            this.fitToImage();
        }

        // CRITICAL FIX: Force tile pane to be explicitly visible
        // Sometimes CSS or Leaflet state can hide the tile pane initially
        const tilePane = this.map.getPane('tilePane');
        if (tilePane) {
            tilePane.setCssStyles({ opacity: '1' });
            tilePane.setCssStyles({ visibility: 'visible' });
            tilePane.setCssStyles({ display: 'block' });
            
        }

        // Force a tile redraw after setting view
        tileLayer.redraw();
        
        // Force tile layer to update and request tiles
        const tlInternal = tileLayer as unknown as LeafletInternalLayer;
        if (tlInternal._update) {
            tlInternal._update();
        }

        // CRITICAL FIX: Wait for map to be ready before attempting tile refresh
        // This ensures the map and tile layer are fully initialized
        this.map.whenReady(() => {
            if (!this.map) return;

            
            // Reset flag to allow forceTileRefresh to run
            this.hasRenderedTiles = false;
            
            // Use requestAnimationFrame to ensure DOM is fully updated
            window.requestAnimationFrame(() => {
                if (this.map) {
                    this.forceTileRefresh();
                }
            });
        });


        
        
        
        
        
    }

    /**
     * Initialize map using standard L.imageOverlay
     * Used for small images or when tiles don't exist
     */
    private async initializeStandardImageMap(imagePath: string): Promise<void> {
        
        
        // Verify file exists before attempting to get resource path
        const imageFile = this.plugin.app.vault.getAbstractFileByPath(imagePath);
        if (!imageFile) {
            throw new Error(t('rendererImageFileNotFoundIn', imagePath));
        }
        
        const imageUrl = this.plugin.app.vault.adapter.getResourcePath(imagePath);
        
        
        if (!imageUrl) {
            throw new Error(t('rendererFailedToGetResourcePath', imagePath));
        }

        // Load image dimensions
        
        const { width, height } = await this.loadImageDimensions(imageUrl);
        this.assertLive();
        

        if (width === 0 || height === 0) {
            throw new Error(t('rendererImageHasInvalidDimensionsX', width, height));
        }

        // Store for later use
        this.imageWidth = width;
        this.imageHeight = height;

        // Get container dimensions
        const containerRect = this.containerEl.getBoundingClientRect();
        const containerWidth = containerRect.width || 800;
        const containerHeight = containerRect.height || 600;
        

        if (containerWidth === 0 || containerHeight === 0) {
        	// intentional
            
        }

        // Create map instance (needed for RasterCoords)
        
        this.map = L.map(this.containerEl, {
            zoomSnap: 0,
            zoomDelta: 0.25,
            scrollWheelZoom: true,
            zoomAnimation: true,
            attributionControl: false,
            zoomControl: true,
            crs: L.CRS.Simple
        });
        this.labelZoomButtons();

        // Initialize RasterCoords helper
        const rc = new RasterCoords(this.map, width, height);
        rc.setup();

        // Calculate zoom range
        // Fix: Use a generous minZoom to ensure the image can always be fully fitted
        // The previous calculation (getMaxZoom() - 5) might not be enough for large images in small containers
        const minZoom = -10; 
        const maxZoom = rc.getMaxZoom() + 3;

        

        this.map.setMinZoom(minZoom);
        this.map.setMaxZoom(maxZoom);

        // Add image overlay
        const bounds: L.LatLngBoundsExpression = [[0, 0], [height, width]];
        this.imageBounds = L.latLngBounds(bounds);

        
        this.imageOverlay = L.imageOverlay(imageUrl, bounds).addTo(this.map);

        // CRITICAL FIX: Listen for image load to trigger invalidateSize
        // This ensures the map recalculates when image is actually loaded
        let imageLoaded = false;
        this.imageOverlay.on('load', () => {
            if (!imageLoaded) {
                imageLoaded = true;
                
                this.hasRenderedTiles = true;
                window.setTimeout(() => {
                    if (this.map) {
                        this.map.invalidateSize({ animate: false });
                        if (this.isInitialized) this.updateImageViewport();
                    }
                }, 50);
            }
        });

        // Wait for DOM
        await new Promise(resolve => window.requestAnimationFrame(resolve));
        this.assertLive();

        // Invalidate size first
        this.map.invalidateSize({ animate: false });

        // Try to restore saved view state BEFORE default positioning to avoid visible jump
        this.updateImageViewport();
        const restoredSavedState = this.restoreSavedViewState();

        if (!restoredSavedState) {
            // No saved state - fill the viewer without surrounding canvas.
            this.fitToImage();
        }

        // Force image overlay to be visible
        // This addresses similar visibility issues as with tile layers
        const overlayPane = this.map.getPane('overlayPane');
        if (overlayPane) {
            overlayPane.setCssStyles({ opacity: '1' });
            overlayPane.setCssStyles({ visibility: 'visible' });
        }

    }

    /**
     * Initialize a real-world map
     * Following standard Leaflet pattern: L.map() + L.tileLayer()
     * 
     * IMPORTANT:
     * - If a saved view state exists for this map, we should start from that
     *   position instead of the default (London) center. This ensures that
     *   reopening the world map returns the user to their last viewed location.
     */
    private async initializeRealMap(): Promise<void> {
        // Determine map ID so we can check for a saved view state
        const mapId = this.params.mapId || this.params.id;

        // Use saved view state if available; otherwise fall back to defaults
        const savedState = mapId ? this.plugin.getMapViewState(mapId) : null;

        let initialCenter: [number, number];
        let initialZoom: number;

        if (savedState) {
            initialCenter = [savedState.center.lat, savedState.center.lng];
            initialZoom = savedState.zoom;
            
        } else {
            // Use default coordinates if not provided (London, UK as a reasonable default)
            initialCenter = [
                this.params.lat ?? 51.5074,
                this.params.long ?? -0.1278
            ];
            initialZoom = this.params.defaultZoom ?? 13;
            
        }

        // Ensure container has an ID for Leaflet
        if (!this.containerEl.id) {
            this.containerEl.id = `leaflet-map-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
        }

        // Ensure container is in the DOM and has dimensions
        const rect = this.containerEl.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
            
            await new Promise(resolve => window.setTimeout(resolve, 100));
            this.assertLive();
        }

        // Create map using L.map() factory function with element directly
        // Using element instead of ID ensures Leaflet can find it
        this.map = L.map(this.containerEl, {
            // CRITICAL: Explicitly enable scroll wheel zoom
            scrollWheelZoom: true,
            // Smooth zoom options optimized for trackpad/mouse wheel
            zoomDelta: 0.1,           // Smaller increments for finer control
            zoomSnap: 0,              // No snapping = completely fluid
            wheelPxPerZoomLevel: 120, // Higher = slower zoom, smoother trackpad feel
            // NOTE: Removed wheelDebounceTime - it causes choppy/stuttery zoom!
            zoomAnimation: true,
            fadeAnimation: true,
            markerZoomAnimation: true,
            // Smooth panning
            inertia: true,
            inertiaDeceleration: 3000,
            inertiaMaxSpeed: 1500,
            easeLinearity: 0.25
        }).setView(initialCenter, initialZoom);

        // Set zoom limits
        if (this.params.minZoom !== undefined) this.map.setMinZoom(this.params.minZoom);
        if (this.params.maxZoom !== undefined) this.map.setMaxZoom(this.params.maxZoom);

        

        // Determine tile server
        const tileUrl = this.getTileServerUrl();

        

        // Add tile layer using L.tileLayer() factory function
        L.tileLayer(tileUrl, {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            maxZoom: 19
        }).addTo(this.map);

        // CRITICAL: Force map to recognize its size and load tiles immediately
        // Without this, tiles may not load until user zooms/pans
        this.map.whenReady(() => {
            if (this.map) {
                this.map.invalidateSize({ animate: false });
                if (this.isInitialized) this.updateImageViewport();

                // Force tile layers to update after invalidateSize
                this.map.eachLayer((layer: L.Layer) => {
                    const tl = layer as unknown as LeafletInternalLayer;
                    if (tl._url || tl.getTileUrl) {
                        tl.redraw?.();
                    }
                });
            }
        });
        this.labelZoomButtons();

        
    }

    /**
     * Get tile server URL based on settings
     */
    private getTileServerUrl(): string {
        // Custom tile server from parameters
        if (this.params.tileServer) {
            return this.params.tileServer;
        }

        // Dark mode tiles
        if (this.params.darkMode) {
            return 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
        }

        // Default OpenStreetMap
        return 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    }

    /**
     * Add markers to the map
     */
    private async addMarkers(): Promise<void> {
        if (!this.map) return;

        const liveLocations = await this.plugin.listLocations();
        const locationIds = new Set(liveLocations.map(l => l.id || l.name));
        const markerDefinitions: MarkerDefinition[] = persistedMapMarkers((this.params.persistedMarkers ?? []).filter(m => !m.linkedLocationId || locationIds.has(m.linkedLocationId)));

        // Parse explicit marker strings from parameters
        if (this.params.marker) {
            const markerStrings = Array.isArray(this.params.marker)
                ? this.params.marker
                : [this.params.marker];

            for (const markerStr of markerStrings) {
                const parsed = parseMarkerString(markerStr);
                if (parsed.loc) {
                    markerDefinitions.push(parsed as MarkerDefinition);
                }
            }
        }

        // Load markers from files (legacy support)
        if (this.params.markerFile) {
            const fileMarkers = await this.loadMarkersFromFiles(this.params.markerFile);
            markerDefinitions.push(...fileMarkers);
        }

        // Use EntityMarkerDiscovery for comprehensive entity discovery
        const discovery = new EntityMarkerDiscovery(this.plugin.app, this.plugin);
        const discoveredMarkers = await discovery.discoverMarkers(
            this.params.mapId || this.params.id, // mapId
            markerDefinitions, // explicit markers
            this.params.markerTag ? (Array.isArray(this.params.markerTag) ? this.params.markerTag : [this.params.markerTag]) : undefined
        );

        // Add each marker to the map
        for (const markerDef of discoveredMarkers) {
            // Native MapEntityRenderer owns entity icons, stacking, hover and popups.
            // Keep this layer for authored/manual pins only; never cover native nodes.
            if (markerDef.entityId && (this.params.mapId || this.params.id)) continue;
            this.addMarker(markerDef);
        }
    }

    /**
     * Add a single marker to the map
     */
    addMarker(markerDef: MarkerDefinition): void {
        if (!this.map) return;

        // Convert location to LatLng
        const latLng = this.convertToLatLng(markerDef.loc, markerDef.percent);

        // Create icon
        const icon = this.createMarkerIcon(markerDef);

        // Create marker using L.marker() factory
        const marker = L.marker(latLng, { icon });

        // Add click handler for links
        if (markerDef.link) {
            marker.on('click', () => {
                this.handleMarkerClick(markerDef);
            });
        }

        if (!this.options.readOnly) marker.on('contextmenu', () => { void (async () => {
            const mapId = this.params.mapId || this.params.id;
            if (!mapId || !await confirmWithModal(this.plugin.app, { title: t('mapEntityRendererRemoveMapNode'), body: t('rendererRemoveThisPinFromThis') })) return;
            try {
                if (markerDef.entityId && markerDef.entityType) await detachFromMaps(this.plugin, markerDef.entityType, markerDef.entityId, markerDef.entityName, mapId);
                else {
                    const record = (await this.plugin.listMaps()).find(m => (m.id || m.name) === mapId);
                    const file = record?.filePath ? this.plugin.app.vault.getAbstractFileByPath(record.filePath) : null;
                    if (file instanceof TFile) {
                        await this.plugin.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
                            removeFrontmatterEntryById(fm, 'markers', markerDef.id);
                        });
                    }
                }
                marker.remove();
            } catch (error) { new Notice(t('gridControllerRemovalFailed0', String(error))); }
        })(); });
        this.markerExportMeta.set(marker, {
            color: markerDef.iconColor ?? '#3b82f6',
            label: markerDef.entityName || (markerDef.link ? extractLinkPath(markerDef.link) : '') || markerDef.description || ''
        });
        // Add tooltip
        if (markerDef.description) {
            marker.bindTooltip(markerDef.description);
        }

        // Add to map
        marker.addTo(this.map);

        // Track marker
        const markerId = markerDef.id ?? this.generateMarkerId();
        this.markers.set(markerId, marker);
    }

    /**
     * Create a marker icon
     */
    private createMarkerIcon(markerDef: MarkerDefinition): L.DivIcon {
        const iconHtml = this.getMarkerIconHtml(markerDef);

        return L.divIcon({
            html: iconHtml,
            className: 'storyteller-map-marker',
            iconSize: [32, 32],
            iconAnchor: [16, 32],
            popupAnchor: [0, -32]
        });
    }

    /**
     * Get marker icon HTML
     */
    private getMarkerIconHtml(markerDef: MarkerDefinition): string {
        const color = markerDef.iconColor ?? '#3b82f6';

        // Use custom icon if provided
        if (markerDef.icon) {
            return markerDef.icon;
        }

        // Default marker SVG based on type
        // Supports all entity types: location, character, event, item, group,
        // culture, economy, magicsystem, scene, reference
        switch (markerDef.type) {
            case 'location':
                return this.createLocationIcon(color);
            case 'character':
                return this.createCharacterIcon(color);
            case 'event':
                return this.createEventIcon(color);
            case 'item':
                return this.createItemIcon(color);
            case 'group':
                return this.createGroupIcon(color);
            case 'culture':
                return this.createCultureIcon(color);
            case 'economy':
                return this.createEconomyIcon(color);
            case 'magicsystem':
                return this.createMagicSystemIcon(color);
            case 'scene':
                return this.createSceneIcon(color);
            case 'reference':
                return this.createReferenceIcon(color);
            default:
                return this.createDefaultIcon(color);
        }
    }

    /**
     * Create default marker icon SVG
     */
    private createDefaultIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"
                      fill="${color}"
                      stroke="#fff"
                      stroke-width="1"/>
            </svg>
        `;
    }

    /**
     * Create location marker icon
     */
    private createLocationIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="10" r="8" fill="${color}" stroke="#fff" stroke-width="2"/>
                <circle cx="12" cy="10" r="3" fill="#fff"/>
            </svg>
        `;
    }

    /**
     * Create character marker icon
     */
    private createCharacterIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="8" r="4" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <path d="M12 14c-4 0-7 2-7 4v2h14v-2c0-2-3-4-7-4z"
                      fill="${color}"
                      stroke="#fff"
                      stroke-width="1.5"/>
            </svg>
        `;
    }

    /**
     * Create event marker icon
     */
    private createEventIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"
                      fill="none"
                      stroke="${color}"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"/>
            </svg>
        `;
    }

    /**
     * Create plot item marker icon
     */
    private createItemIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <rect x="6" y="4" width="12" height="16" rx="2"
                      fill="${color}"
                      stroke="#fff"
                      stroke-width="1.5"/>
                <path d="M9 8h6M9 12h6M9 16h4"
                      stroke="#fff"
                      stroke-width="1.5"
                      stroke-linecap="round"/>
            </svg>
        `;
    }

    /**
     * Create group/faction marker icon
     */
    private createGroupIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2L2 7l10 5 10-5-10-5z"
                      fill="${color}"
                      stroke="#fff"
                      stroke-width="1.5"/>
                <path d="M2 17l10 5 10-5M2 12l10 5 10-5"
                      fill="none"
                      stroke="${color}"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"/>
            </svg>
        `;
    }

    /**
     * Create culture marker icon (theater masks)
     */
    private createCultureIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <circle cx="9" cy="10" r="6" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <circle cx="7" cy="9" r="1" fill="#fff"/>
                <circle cx="11" cy="9" r="1" fill="#fff"/>
                <path d="M7 12c1 1 3 1 4 0" stroke="#fff" stroke-width="1" fill="none" stroke-linecap="round"/>
                <circle cx="15" cy="12" r="5" fill="${color}" stroke="#fff" stroke-width="1.5" opacity="0.8"/>
                <circle cx="13.5" cy="11" r="0.8" fill="#fff"/>
                <circle cx="16.5" cy="11" r="0.8" fill="#fff"/>
                <path d="M14 14c0.8-0.8 2.2-0.8 3 0" stroke="#fff" stroke-width="1" fill="none" stroke-linecap="round"/>
            </svg>
        `;
    }

    /**
     * Create economy marker icon (coin/currency)
     */
    private createEconomyIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="9" fill="${color}" stroke="#fff" stroke-width="2"/>
                <text x="12" y="16" text-anchor="middle" fill="#fff" font-size="10" font-weight="bold">$</text>
            </svg>
        `;
    }

    /**
     * Create magic system marker icon (sparkles/star)
     */
    private createMagicSystemIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4-6.2-4.5-6.2 4.5 2.4-7.4-6.2-4.5h7.6z"
                      fill="${color}"
                      stroke="#fff"
                      stroke-width="1.5"
                      stroke-linejoin="round"/>
                <circle cx="12" cy="10" r="2" fill="#fff"/>
            </svg>
        `;
    }

    /**
     * Create scene marker icon (clapperboard)
     */
    private createSceneIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <rect x="3" y="8" width="18" height="12" rx="2" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <path d="M3 8l3-4h12l3 4" fill="${color}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>
                <line x1="6" y1="4" x2="8" y2="8" stroke="#fff" stroke-width="1.5"/>
                <line x1="11" y1="4" x2="13" y2="8" stroke="#fff" stroke-width="1.5"/>
                <line x1="16" y1="4" x2="18" y2="8" stroke="#fff" stroke-width="1.5"/>
            </svg>
        `;
    }

    /**
     * Create reference marker icon (book)
     */
    private createReferenceIcon(color: string): string {
        return `
            <svg width="32" height="32" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M4 4h6c1 0 2 1 2 2v14c0-1-1-2-2-2H4V4z" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <path d="M20 4h-6c-1 0-2 1-2 2v14c0-1 1-2 2-2h6V4z" fill="${color}" stroke="#fff" stroke-width="1.5"/>
                <line x1="12" y1="6" x2="12" y2="18" stroke="#fff" stroke-width="1"/>
            </svg>
        `;
    }

    /**
     * Handle marker click
     */
    private handleMarkerClick(markerDef: MarkerDefinition): void {
        if (!markerDef.link) return;

        const linkPath = extractLinkPath(markerDef.link);

        // Open the linked file
        const file = this.plugin.app.metadataCache.getFirstLinkpathDest(
            linkPath,
            this.ctx.sourcePath
        );

        if (file) {
            void this.plugin.app.workspace.getLeaf(false).openFile(file);
        } else {
            new Notice(t('rendererFileNotFound0', linkPath));
        }
    }

    /**
     * Convert location to LatLng
     */
    private convertToLatLng(
        loc: L.LatLngExpression | [string | number, string | number],
        isPercent?: boolean
    ): L.LatLng {
        // If already a LatLng, return it
        if (loc instanceof L.LatLng) {
            return loc;
        }

        // If it's a LatLngLiteral, convert it
        if (typeof loc === 'object' && 'lat' in loc && 'lng' in loc) {
            return L.latLng(loc.lat, loc.lng);
        }

        // Must be a tuple
        const tuple = loc as [string | number, string | number];

        if (isPercent && this.params.type === 'image') {
            // Convert percentage to coordinates
            // Bounds are [[0, 0], [height, width]]
            // So 0% = 0, 100% = full dimension
            let height: number;
            let width: number;
            
            if (this.imageOverlay) {
                const bounds = this.imageOverlay.getBounds();
                height = bounds.getNorth(); // = image height (since south is 0)
                width = bounds.getEast();   // = image width (since west is 0)
            } else if (this.imageWidth && this.imageHeight) {
                // Fallback for tiled maps where imageOverlay doesn't exist
                height = this.imageHeight;
                width = this.imageWidth;
            } else {
                // No dimension info available, fall back to direct coordinates
                return L.latLng(
                    typeof tuple[0] === 'string' ? parseFloat(tuple[0]) : tuple[0],
                    typeof tuple[1] === 'string' ? parseFloat(tuple[1]) : tuple[1]
                );
            }

            const xPercent = typeof tuple[1] === 'string'
                ? parseFloat(tuple[1].replace('%', ''))
                : tuple[1];
            const yPercent = typeof tuple[0] === 'string'
                ? parseFloat(tuple[0].replace('%', ''))
                : tuple[0];

            // Convert percentage to coordinates
            // 0% -> 0, 100% -> full dimension
            return L.latLng(
                (yPercent / 100) * height,
                (xPercent / 100) * width
            );
        }

        // Direct coordinates
        return L.latLng(
            typeof tuple[0] === 'string' ? parseFloat(tuple[0]) : tuple[0],
            typeof tuple[1] === 'string' ? parseFloat(tuple[1]) : tuple[1]
        );
    }

    /**
     * Load markers from files
     */
    private async loadMarkersFromFiles(files: string | string[]): Promise<MarkerDefinition[]> {
        const markers: MarkerDefinition[] = [];
        const fileList = Array.isArray(files) ? files : [files];

        for (const filePath of fileList) {
            const linkPath = extractLinkPath(filePath);
            const file = this.plugin.app.metadataCache.getFirstLinkpathDest(
                linkPath,
                this.ctx.sourcePath
            );

            if (file) {
                const fileMarkers = await this.extractMarkersFromFile(file);
                markers.push(...fileMarkers);
            }
        }

        return markers;
    }

    /**
     * Load markers from tags
     */
    private async loadMarkersFromTags(tags: string | string[]): Promise<MarkerDefinition[]> {
        const markers: MarkerDefinition[] = [];
        const tagList = Array.isArray(tags) ? tags : [tags];

        // Get all files with matching tags
        const files = this.plugin.app.vault.getMarkdownFiles();

        for (const file of files) {
            const cache = this.plugin.app.metadataCache.getFileCache(file);
            if (!cache?.frontmatter) continue;

            const fmr = cache.frontmatter as Record<string, unknown>;
            const fileTags: string[] = Array.isArray(fmr['tags']) ? (fmr['tags'] as unknown[]).map(String) : [];
            const hasMatchingTag = tagList.some(tag =>
                fileTags.includes(tag) || fileTags.includes(`#${tag}`)
            );

            if (hasMatchingTag) {
                const fileMarkers = await this.extractMarkersFromFile(file);
                markers.push(...fileMarkers);
            }
        }

        return markers;
    }

    /**
     * Extract markers from file frontmatter
     */
    private async extractMarkersFromFile(file: TFile): Promise<MarkerDefinition[]> {
        const markers: MarkerDefinition[] = [];
        const cache = this.plugin.app.metadataCache.getFileCache(file);

        if (!cache?.frontmatter) return markers;

        const fm = cache.frontmatter as Record<string, unknown>;

        // Check for location data
        if (fm['location'] || (fm['lat'] && fm['long'])) {
            const marker: MarkerDefinition = {
                type: 'default',
                loc: [0, 0],
                link: `[[${file.basename}]]`
            };

            // Parse location
            if (fm['lat'] && fm['long']) {
                marker.loc = [Number(fm['lat']), Number(fm['long'])];
            } else if (fm['location']) {
                // Could be coordinates or reference
                const loc = fm['location'];
                if (Array.isArray(loc) && loc.length >= 2) {
                    marker.loc = [Number(loc[0]), Number(loc[1])];
                }
            }

            // Add metadata
            if (typeof fm['markerIcon'] === 'string') marker.icon = fm['markerIcon'];
            if (typeof fm['markerColor'] === 'string') marker.iconColor = fm['markerColor'];
            if (typeof fm['markerTooltip'] === 'string') marker.description = fm['markerTooltip'];

            markers.push(marker);
        }

        return markers;
    }

    /**
     * Add layers (GeoJSON, GPX, etc.)
     */
    private async addLayers(): Promise<void> {
        if (!this.map) return;

        const geojsonRefs = toOverlayPathList(this.params.geojson);
        const gpxRefs = toOverlayPathList(this.params.gpx);
        if (geojsonRefs.length === 0 && gpxRefs.length === 0) return;

        const failures: string[] = [];
        const loaders: Array<{ kind: 'geojson' | 'gpx'; ref: string; load: (file: TFile) => Promise<L.Layer> }> = [
            ...geojsonRefs.map(ref => ({ kind: 'geojson' as const, ref, load: (file: TFile) => this.loadGeoJsonLayer(file) })),
            ...gpxRefs.map(ref => ({ kind: 'gpx' as const, ref, load: (file: TFile) => this.loadGpxLayer(file) })),
        ];

        for (const { kind, ref, load } of loaders) {
            try {
                const file = this.plugin.app.metadataCache.getFirstLinkpathDest(extractLinkPath(ref), this.ctx.sourcePath);
                if (!file) throw new Error('file not found in vault');
                const layer = await load(file);
                const group = L.layerGroup([layer]).addTo(this.map);
                this.layers.set(`${kind}:${file.path}`, group);
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                console.warn(`[Storyteller Suite] Failed to load ${kind.toUpperCase()} overlay "${ref}": ${message}`);
                failures.push(ref);
            }
        }

        if (failures.length > 0) {
            new Notice(t('rendererSomeMapOverlaysFailedTo', failures.join(', ')));
        }
    }

    /** Read a GeoJSON file and build a Leaflet layer. Coordinates are used as-is (x, y for image maps). */
    private async loadGeoJsonLayer(file: TFile): Promise<L.Layer> {
        const data = parseGeoJsonText(await this.plugin.app.vault.read(file));
        const color = this.params.geojsonColor || '#3388ff';

        return L.geoJSON(data as Parameters<typeof L.geoJSON>[0], {
            style: () => ({ color, weight: 2, fillColor: color, fillOpacity: 0.2 }),
            pointToLayer: (_feature, latlng) => L.circleMarker(latlng, {
                radius: 6, color, fillColor: color, fillOpacity: 0.8,
            }),
            onEachFeature: (feature, layer) => {
                const info = describeOverlayProperties(feature.properties);
                if (info) layer.bindPopup(this.buildOverlayPopup(info));
            },
        });
    }

    /** Read a GPX file and build a Leaflet layer of tracks, routes and waypoints. */
    private async loadGpxLayer(file: TFile): Promise<L.Layer> {
        const text = await this.plugin.app.vault.read(file);
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        if (doc.querySelector('parsererror')) throw new Error('invalid XML');
        const data = parseGpxRoot(doc.documentElement);
        const color = this.params.gpxColor || '#e8590c';
        const layers: L.Layer[] = [];

        for (const track of data.tracks) {
            if (track.points.length === 0) continue;
            const line = L.polyline(track.points.map(p => L.latLng(p.lat, p.lng)), { color, weight: 3 });
            if (track.name) line.bindPopup(this.buildOverlayPopup({ name: track.name }));
            layers.push(line);
        }

        for (const route of data.routes) {
            if (route.points.length === 0) continue;
            const line = L.polyline(route.points.map(p => L.latLng(p.lat, p.lng)), { color, weight: 3, dashArray: '6 4' });
            if (route.name) line.bindPopup(this.buildOverlayPopup({ name: route.name }));
            layers.push(line);
        }

        for (const wpt of data.waypoints) {
            const marker = L.circleMarker(L.latLng(wpt.lat, wpt.lng), {
                radius: 5, color, fillColor: color, fillOpacity: 1,
            });
            const info: OverlayPopupInfo = { name: wpt.name, description: wpt.description };
            if (info.name || info.description) marker.bindPopup(this.buildOverlayPopup(info));
            layers.push(marker);
        }

        return L.layerGroup(layers);
    }

    /** Popup content built with textContent, so file-provided text is never parsed as HTML. */
    private buildOverlayPopup(info: OverlayPopupInfo): HTMLElement {
        const el = this.containerEl.win.createDiv({ cls: 'storyteller-overlay-popup' });
        if (info.name) el.createEl('strong', { text: info.name });
        if (info.description) el.createDiv({ text: info.description });
        return el;
    }

    /**
     * Fit map to bounds
     */
    private fitBounds(): void {
        if (!this.map || this.markers.size === 0) return;

        // For image maps, bounds are already set
        if (this.params.type === 'image') return;

        // For real maps, fit to marker bounds
        const latLngs = Array.from(this.markers.values()).map(m => m.getLatLng());
        if (latLngs.length > 0) {
            const bounds = L.latLngBounds(latLngs);
            this.map.fitBounds(bounds, { padding: [50, 50] });
        }
    }

    /**
     * Load image and get dimensions
     */
    private loadImageDimensions(url: string): Promise<{ width: number; height: number }> {
        return new Promise((resolve, reject) => {
            const img = new Image();
            let timeoutId: number;

            const cleanup = () => {
                window.clearTimeout(timeoutId);
                img.onload = null;
                img.onerror = null;
            };

            img.onload = () => {
                cleanup();
                if (img.width === 0 || img.height === 0) {
                    reject(new Error(t('imageLoadedZeroDimensions')));
                } else {
                    
                    resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
                }
            };

            img.onerror = (error) => {
                cleanup();
                
                reject(new Error(t('imageLoadFailed', url)));
            };

            // Set timeout for image loading (30 seconds)
            timeoutId = window.setTimeout(() => {
                cleanup();
                reject(new Error(t('imageLoadTimeout', url)));
            }, 30000);

            // Start loading
            img.src = url;
        });
    }

    /**
     * Generate a unique marker ID
     */
    private generateMarkerId(): string {
        return `marker-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    }

    /**
     * Invalidate map size - forces Leaflet to recalculate dimensions
     * Called when device orientation changes or container is resized
     * CRITICAL: Also updates tile layers to prevent tiles from disappearing
     */
    invalidateSize(): void {
        if (this.map) {
            // Use requestAnimationFrame to ensure DOM has updated
            window.requestAnimationFrame(() => {
                if (this.map) {
                    this.map.invalidateSize({ animate: false });
                    if (this.isInitialized) this.updateImageViewport();

                    // CRITICAL FIX: Force tile layers to update after invalidateSize
                    // Without this, tiles can disappear when container resizes
                    const tileLayers: LeafletInternalLayer[] = [];
                    this.map.eachLayer((layer: L.Layer) => {
                        const tl = layer as unknown as LeafletInternalLayer;
                        if (tl._url || tl.getTileUrl) {
                            tileLayers.push(tl);
                        }
                    });

                    // Add tiles for the new size only. Removing and reloading every tile here
                    // made the map flicker whenever a sidebar opened or closed.
                    tileLayers.forEach(tl => {
                        if (tl._update) {
                            tl._update();
                        }
                    });
                }
            });
        }
    }

    /**
     * Invalidate map size with aggressive tile refresh
     * Used when sidebars open/close to prevent grey screen
     * Forces tiles to re-render even if they've already rendered
     */
    private invalidateSizeWithTileRefresh(): void {
        if (!this.map || !this.isInitialized) return;

        

        // Use requestAnimationFrame to ensure DOM has fully updated
        window.requestAnimationFrame(() => {
            if (!this.map) return;

            // Step 1: Invalidate the map size to recalculate dimensions
            this.map.invalidateSize({ animate: false });
            if (this.isInitialized) this.updateImageViewport();

            // Step 2: Force all tile layers to update and be visible
            this.map.eachLayer((layer: L.Layer) => {
                const tl = layer as unknown as LeafletInternalLayer;
                if (tl._url || tl.getTileUrl || layer instanceof L.TileLayer) {
                    // Force the tile layer to recalculate visible tiles
                    if (tl._resetView) {
                        tl._resetView();
                    }
                    if (tl._update) {
                        tl._update();
                    }
                    // No redraw(): a resize keeps the tiles it has and only adds the ones the new
                    // size needs. Redrawing here removed every tile and made the map flicker.

                    // Force visibility on tile container
                    const container = tl.getContainer?.();
                    if (container) {
                        container.setCssStyles({ opacity: '1' });
                        container.setCssStyles({ visibility: 'visible' });
                        container.setCssStyles({ display: 'block' });

                        // Force visibility on all tile images
                        const tiles = container.querySelectorAll('img');
                        tiles.forEach((tile: HTMLElement) => {
                            tile.setCssStyles({ opacity: '1' });
                            tile.setCssStyles({ visibility: 'visible' });
                        });
                    }
                }
            });

            // Step 3: Force tile pane visibility
            const tilePane = this.map.getPane('tilePane');
            if (tilePane) {
                tilePane.setCssStyles({ opacity: '1' });
                tilePane.setCssStyles({ visibility: 'visible' });
                tilePane.setCssStyles({ display: 'block' });
            }

            // Step 4: Fire events to trigger Leaflet's internal tile loading
            this.map.fire('moveend');
            this.map.fire('zoomend');

        });
    }

    /**
     * Reset image maps (including tiled maps) to a centered, viewer-filling view.
     * Aspect-ratio differences are cropped, never stretched or letterboxed.
     */
    fitToImage(): void {
        if (!this.map || !this.imageBounds) return;
        const zoom = constrainImageViewport(this.map, this.imageBounds);
        if (zoom !== null) {
            this.map.setView(this.imageBounds.getCenter(), zoom, { animate: false });
        }
    }

    /** Recompute limits on resize; Leaflet clamps zoom and center without a reset. */
    private updateImageViewport(): void {
        if (!this.map || !this.imageBounds) return;
        constrainImageViewport(this.map, this.imageBounds);
    }

    /**
     * Refresh entities on the map without reloading the entire map
     * Useful after adding/removing entities
     */
    async refreshEntities(): Promise<void> {
        if (!this.mapEntityRenderer || !this.params.mapId) return;

        const mapId = this.params.mapId;
        for (const marker of this.markers.values()) marker.remove();
        this.markers.clear();
        const record = (await this.plugin.listMaps()).find(m => (m.id || m.name) === mapId);
        this.params.persistedMarkers = record?.markers ?? [];
        await this.addMarkers();
        // Refresh both locations and entities to ensure markers appear at correct positions
        await this.mapEntityRenderer.renderLocationsForMap(mapId);
        await this.mapEntityRenderer.renderEntitiesForMap(mapId);
    }

    /**
     * Check if a saved view state exists for this map (synchronous)
     * Used to determine whether to skip default positioning during initialization
     */
    private hasSavedViewState(): boolean {
        if (this.options.persistViewState === false) return false;
        const mapId = this.params.mapId || this.params.id;
        if (!mapId) return false;
        return !!this.plugin.getMapViewState(mapId);
    }

    /**
     * Restore saved map view state (zoom and center position)
     * Called during initialization to return user to their last viewed position
     * @returns true if a saved state was restored, false otherwise
     */
    private restoreSavedViewState(): boolean {
        if (!this.map || this.options.persistViewState === false) return false;

        const mapId = this.params.mapId || this.params.id;
        if (!mapId) return false;

        const savedState = this.plugin.getMapViewState(mapId);
        if (!savedState || !Number.isFinite(savedState.zoom) ||
            !Number.isFinite(savedState.center?.lat) || !Number.isFinite(savedState.center?.lng)) {
            
            return false;
        }

        

        try {
            // Restore view with saved zoom and center
            this.map.setView(
                [savedState.center.lat, savedState.center.lng],
                savedState.zoom,
                { animate: false }
            );
            
            return true;
        } catch {
            
            return false;
        }
    }

    /** Update which location pins carry the current-scene and selected styles. */
    setPinHighlight(highlight: LocationPinHighlight | undefined): void {
        this.options.pinHighlight = highlight;
        this.mapEntityRenderer?.refreshPinHighlight();
    }

    /** Overlay a grid across the image, spaced in image pixels. */
    private addBoardGrid(): void {
        const gridSize = this.options.gridSize ?? 0;
        if (!this.map || !this.imageBounds || !(gridSize > 0)) return;
        const north = this.imageBounds.getNorth();
        const east = this.imageBounds.getEast();
        // Cap the line count so a small grid on a large image stays cheap to draw.
        const maxLinesPerAxis = 200;
        const step = Math.max(gridSize, Math.ceil(Math.max(north, east) / maxLinesPerAxis / gridSize) * gridSize);
        const lineStyle = { color: '#ffffff', weight: 1, opacity: 0.2, interactive: false };
        const lines: L.Polyline[] = [];
        for (let x = 0; x <= east; x += step) lines.push(L.polyline([[0, x], [north, x]], lineStyle));
        for (let y = 0; y <= north; y += step) lines.push(L.polyline([[y, 0], [y, east]], lineStyle));
        this.gridLayer = L.layerGroup(lines).addTo(this.map);
    }

    /**
     * The Map Ink drawing from the map note, with its legend. Read-only when the renderer is.
     * Linked items open their location when clicked.
     */
    private addInk(): void {
        if (!this.map) return;
        const leaflet = L as unknown as InkLayerLeafletNamespace;
        const host = this.readOnlyInkHost();
        this.inkLayer = createInkLayer(leaflet, {
            host,
            readOnly: this.options.readOnly === true,
            onItemClick: id => this.openInkItemLocation(id),
        });
        this.inkLayer.setDoc(this.params.ink ?? defaultInkDoc());
        this.inkLayer.addTo(this.map);
        this.inkLegend = new InkLegend(this.map.getContainer(), host, {});
        this.inkLegend.setDoc(this.inkLayer.getDoc());
    }

    /** A host for the legend and the read-only drawing. It can show and open things, but never saves. */
    private readOnlyInkHost(): ObsidianInkHost {
        return new ObsidianInkHost({
            plugin: this.plugin,
            load: () => this.inkLayer?.getDoc() ?? defaultInkDoc(),
            save: () => Promise.reject(new Error(t('rendererThisDrawingCanOnlyBe'))),
        });
    }

    /** Opens the location an ink item is linked to. Uses onLocationSelect when the host gives one. */
    private openInkItemLocation(id: string): void {
        const item: InkItem | undefined = this.inkLayer?.getDoc().items.find(candidate => candidate.id === id);
        if (!item?.locationId) return;
        const locationId = item.locationId;
        void findLocation(this.plugin, locationId).then(location => {
            if (!location) return;
            if (this.options.onLocationSelect) this.options.onLocationSelect(location);
            else openLocationNote(this.plugin.app, location);
        });
    }

    /** The Map Ink layer, so the map view can edit and redraw it. Null before initialisation. */
    getInkLayer(): InkLayer | null {
        return this.inkLayer;
    }

    /** The legend for the drawing. Null before initialisation. */
    getInkLegend(): InkLegend | null {
        return this.inkLegend;
    }

    /**
     * Get the map ID for this renderer
     */
    getMapId(): string | undefined {
        return this.params.mapId || this.params.id;
    }

    /**
     * Set up position saving when user moves/zooms the map
     * Debounced to avoid too many saves during continuous movement
     */
    private setupPositionSaving(): void {
        if (!this.map || this.options.persistViewState === false) return;

        const mapId = this.getMapId();
        if (!mapId) return;

        let saveTimeout: number | null = null;

        const savePosition = () => {
            if (!this.map) return;
            
            // Clear any pending save
            if (saveTimeout) {
                window.clearTimeout(saveTimeout);
            }

            // Debounce: wait 500ms after last movement before saving
            saveTimeout = window.setTimeout(() => {
                if (!this.map) return;
                
                const zoom = this.map.getZoom();
                const center = this.map.getCenter();
                
                void this.plugin.saveMapViewState(mapId, zoom, {
                    lat: center.lat,
                    lng: center.lng
                });
            }, 500);
        };

        // Listen for both move and zoom events
        this.map.on('moveend', savePosition);
        this.map.on('zoomend', savePosition);

        // Clean up on unload
        this.register(() => {
            if (saveTimeout) {
                window.clearTimeout(saveTimeout);
            }
            if (this.map) {
                this.map.off('moveend', savePosition);
                this.map.off('zoomend', savePosition);
            }
        });
    }


    /**
     * Component lifecycle: called when component is loaded into DOM
     * This is called automatically by Obsidian when the component is added to the DOM
     * Following javalent-obsidian-leaflet pattern
     */
    onload(): void {
        // Obsidian (and MapView's deferred addChild) can call onload after a switch already unloaded this renderer.
        if (this.disposed) return;

        // If map hasn't been initialized yet, initialize it now
        // This ensures the container is in the DOM before initialization
        // Use a small delay to ensure the container has been properly reflowed
        if (!this.isInitialized && !this.initializationPromise) {
            // Use setTimeout instead of requestAnimationFrame for more reliable timing
            // This gives the browser time to fully process the DOM insertion and layout
            window.setTimeout(() => { void (async () => {
                try {
                    
                    await this.initialize();
                    
                    
                    // CRITICAL: Force tile refresh after initialization completes
                    // This ensures tiles render immediately without waiting for user interaction
                    window.setTimeout(() => {
                        if (this.map && this.isInitialized) {
                            
                            this.hasRenderedTiles = false;
                            this.forceTileRefresh();
                        }
                    }, 100);
                } catch (error) {
                    if (this.disposed) return;
                    // Show error in the container
                    this.showErrorInContainer(`Map initialization failed: ${error instanceof Error ? error.message : String(error)}`);
                }
            })(); }, 50); // 50ms delay for DOM reflow
        } else if (this.isInitialized && this.map) {
            // If already initialized, invalidate size and force tile refresh
            window.requestAnimationFrame(() => {
                this.invalidateSize();
                // Also force tile refresh in case tiles didn't render
                if (!this.hasRenderedTiles) {
                    this.forceTileRefresh();
                }
            });
        }
    }

    /**
     * Display an error message in the map container
     */
    private showErrorInContainer(message: string): void {
        if (!this.containerEl) return;
        
        this.containerEl.empty();
        const errorDiv = this.containerEl.createDiv('storyteller-map-error');
        errorDiv.setCssStyles({ padding: '1em' });
        errorDiv.setCssStyles({ border: '1px solid var(--background-modifier-error)' });
        errorDiv.setCssStyles({ borderRadius: '4px' });
        errorDiv.setCssStyles({ backgroundColor: 'var(--background-modifier-error)' });
        errorDiv.setCssStyles({ color: 'var(--text-error)' });
        errorDiv.setCssStyles({ textAlign: 'center' });

        const title = errorDiv.createEl('strong');
        title.textContent = t('rendererMapError');

        const text = errorDiv.createSpan();
        text.textContent = message;
        
        
    }

    /**
     * Component lifecycle: cleanup when unloaded
     * Called automatically by Obsidian when the markdown section is unloaded
     */
    onunload(): void { void (async () => {
        this.disposed = true;
        // Clean up MapEntityRenderer
        if (this.mapEntityRenderer) {
            this.mapEntityRenderer.cleanup();
            this.mapEntityRenderer = null;
        }

        // Clean up ResizeObserver
        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }

        // Clean up IntersectionObserver
        if (this.intersectionObserver) {
            this.intersectionObserver.disconnect();
            this.intersectionObserver = null;
        }

        // Remove overlay layers (GeoJSON/GPX) before the map is torn down
        this.layers.forEach(layer => layer.remove());
        this.gridLayer?.remove();
        this.gridLayer = null;
        this.inkLegend?.destroy();
        this.inkLegend = null;
        this.inkLayer?.destroy();
        this.inkLayer = null;

        if (this.workspaceResizeRef) {
            this.plugin.app.workspace.offref(this.workspaceResizeRef);
            this.workspaceResizeRef = null;
        }

        if (this.map) {
            this.map.remove();
            this.map = null;
        }

        this.markers.clear();
        this.layers.clear();
        this.imageOverlay = null;
        this.baseImagePath = null;
        this.isInitialized = false;
        this.initializationPromise = null;
        this.hasRenderedTiles = false;
    })(); }

    /**
     * Destroy the map and cleanup (legacy method, kept for compatibility)
     */
    destroy(): void {
        void this.onunload();
    }

    /**
     * Get the Leaflet map instance
     */
    getImageBounds(): L.LatLngBounds | null { return this.imageBounds; }

    /**
     * Draw what the viewer currently shows of an image map onto a PNG: the
     * source image at its current placement, then the visible markers with
     * their labels. Returns null for tile (real-world) maps, which have no
     * single base image to draw.
     */
    async renderViewAsPng(): Promise<Blob | null> {
        const map = this.map;
        const bounds = this.imageBounds;
        const imagePath = this.baseImagePath;
        if (!map || !bounds || !imagePath) return null;
        if (!imageMimeForPath(imagePath)) return null;

        const size = map.getSize();
        const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
        const markers: { x: number; y: number; color: string; label?: string }[] = [];
        for (const marker of this.markers.values()) {
            // Markers removed by zoom limits or layer toggles have no element.
            if (!marker.getElement()) continue;
            const point = map.latLngToContainerPoint(marker.getLatLng());
            const meta = this.markerExportMeta.get(marker);
            markers.push({ x: point.x, y: point.y, color: meta?.color ?? '#3b82f6', label: meta?.label });
        }

        const plan = planImageExport({
            viewWidth: size.x,
            viewHeight: size.y,
            scale,
            imageNorthWest: map.latLngToContainerPoint(bounds.getNorthWest()),
            imageSouthEast: map.latLngToContainerPoint(bounds.getSouthEast()),
            markers
        });
        if (!plan) return null;

        const canvas = this.containerEl.ownerDocument.win.createEl('canvas');
        canvas.width = plan.width;
        canvas.height = plan.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        const background = getComputedStyle(this.containerEl).backgroundColor;
        if (background && !/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*0\s*\)/.test(background)) {
            ctx.fillStyle = background;
            ctx.fillRect(0, 0, plan.width, plan.height);
        }

        const image = await this.loadImageForExport(imagePath);
        ctx.drawImage(image, plan.image.x, plan.image.y, plan.image.width, plan.image.height);

        // The Map Ink drawing sits over the image and under the entity markers, as on the map.
        const inkDoc = this.inkLayer?.getDoc();
        if (inkDoc && inkDoc.items.length > 0) {
            await this.drawInkForExport(ctx, inkDoc, plan, map, map.latLngToContainerPoint(bounds.getNorthWest()), map.latLngToContainerPoint(bounds.getSouthEast()));
        }

        ctx.lineWidth = 2 * plan.scale;
        ctx.font = `600 ${12 * plan.scale}px sans-serif`;
        ctx.textBaseline = 'middle';
        for (const marker of plan.markers) {
            ctx.beginPath();
            ctx.arc(marker.x, marker.y, marker.radius, 0, Math.PI * 2);
            ctx.fillStyle = marker.color;
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
            if (marker.label) {
                ctx.textAlign = marker.label.align;
                ctx.lineWidth = 3 * plan.scale;
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
                ctx.strokeText(marker.label.text, marker.label.x, marker.label.y);
                ctx.fillStyle = '#ffffff';
                ctx.fillText(marker.label.text, marker.label.x, marker.label.y);
                ctx.lineWidth = 2 * plan.scale;
            }
        }

        return await new Promise<Blob | null>((resolve, reject) => {
            try {
                canvas.toBlob(blob => resolve(blob), 'image/png');
            } catch (error) {
                reject(error instanceof Error ? error : new Error(String(error)));
            }
        });
    }

    /**
     * Draw the Map Ink drawing onto the export canvas. The drawing is placed where the image is in
     * the export, so it lines up with the image at any export scale.
     */
    private async drawInkForExport(
        ctx: CanvasRenderingContext2D,
        doc: InkDoc,
        plan: ExportPlan,
        map: L.Map,
        nw: L.Point,
        se: L.Point,
    ): Promise<void> {
        const refZoom = map.options.crs === L.CRS.Simple ? 0 : map.getMinZoom();
        const kx = plan.image.width / (se.x - nw.x);
        const ky = plan.image.height / (se.y - nw.y);
        const toCanvas = (container: { x: number; y: number }) => ({
            x: plan.image.x + (container.x - nw.x) * kx,
            y: plan.image.y + (container.y - nw.y) * ky,
        });
        const origin = toCanvas(map.latLngToContainerPoint(map.unproject([0, 0], refZoom)));
        const svg = buildInkExportSvg(doc, {
            width: plan.width,
            height: plan.height,
            originX: origin.x,
            originY: origin.y,
            scale: map.getZoomScale(map.getZoom(), refZoom) * kx,
            viewScale: map.getZoomScale(map.getZoom(), refZoom),
            project: p => {
                const q = map.project([p[0], p[1]], refZoom);
                return { x: q.x, y: q.y };
            },
        });
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
        try {
            const img = this.containerEl.ownerDocument.win.createEl('img');
            img.src = url;
            await img.decode();
            ctx.drawImage(img, 0, 0, plan.width, plan.height);
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    /** Read a vault image into a decoded element. Blob URLs are same-origin, so the canvas stays untainted. */
    private async loadImageForExport(imagePath: string): Promise<HTMLImageElement> {
        const mime = imageMimeForPath(imagePath) ?? 'application/octet-stream';
        const data = await this.plugin.app.vault.adapter.readBinary(imagePath);
        const url = URL.createObjectURL(new Blob([data], { type: mime }));
        try {
            return await new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error(t('imageDecodeFailed', imagePath)));
                img.src = url;
            });
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    getMap(): L.Map | null {
        return this.map;
    }

    /** Leaflet labels its zoom buttons in English, so set the interface language here. */
    private labelZoomButtons(): void {
        const labels = { in: t('timelineControlsBuilderZoomIn'), out: t('timelineControlsBuilderZoomOut') };
        for (const side of ['in', 'out'] as const) {
            const button = this.containerEl.querySelector(`.leaflet-control-zoom-${side}`);
            button?.setAttribute('title', labels[side]);
            button?.setAttribute('aria-label', labels[side]);
        }
    }

    /**
     * Zoom in - instant zoom like Google Maps
     * Note: Mouse wheel uses smooth scrolling (configured in map options)
     * Button clicks should be instant for best UX
     */
    zoomIn(): void {
        if (this.map) {
            const currentZoom = this.map.getZoom();
            // Zoom by 1 full level, instant (no animation) like Google Maps buttons
            this.map.setZoom(Math.round(currentZoom) + 1, {
                animate: false  // Instant zoom for crisp, responsive feel
            });
        }
    }

    /**
     * Zoom out - instant zoom like Google Maps
     */
    zoomOut(): void {
        if (this.map) {
            const currentZoom = this.map.getZoom();
            // Zoom by 1 full level, instant (no animation) like Google Maps buttons
            this.map.setZoom(Math.round(currentZoom) - 1, {
                animate: false  // Instant zoom for crisp, responsive feel
            });
        }
    }

    /**
     * Reset zoom to default level
     */
    resetZoom(): void {
        if (this.imageBounds) {
            this.fitToImage();
            return;
        }
        if (this.map && this.params.defaultZoom !== undefined) {
            // Quick animation for reset (not instant, but fast)
            this.map.setZoom(this.params.defaultZoom, {
                animate: true,
                duration: 0.15
            });
        }
    }

    /**
     * Unload the renderer (alias for onunload)
     */
    unload(): void {
        void this.onunload();
    }
}
