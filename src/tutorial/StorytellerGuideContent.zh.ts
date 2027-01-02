import type { StorytellerGuideText } from './StorytellerGuideContent';

/**
 * Chinese text for the in-app guides. Sections and images follow the order of the
 * English guide, which owns the image addresses. Command, menu and button names
 * match the labels the plugin shows in Chinese.
 */
export function getGettingStartedGuideZh(version: string): StorytellerGuideText {
    return {
        title: '入门',
        introHtml: `
            <p><strong>Storyteller Suite ${version}</strong> 将故事数据保存在 Markdown 笔记中，同时在 Obsidian 内提供完整的写作、时间线、地图、世界构建和战役流程。</p>
            <p>本指南帮助你整洁地设置仓库，并了解各大系统如何相互配合。</p>
        `,
        sections: [
            {
                title: '快速入门清单',
                bodyHtml: `
                    <ol>
                        <li>通过侧边栏图标或命令 <code>Storyteller Suite: 打开仪表板</code> 打开仪表板。</li>
                        <li>创建一个故事。如果你已有自己的文件夹结构，请先启用自定义文件夹。</li>
                        <li>创建几个核心实体：人物、地点、事件、场景，以及至少一张地图。</li>
                        <li>打开“写作”，管理章节、场景、草稿和编译流程。</li>
                        <li>打开时间线，以时间线或甘特图模式规划事件。</li>
                        <li>如果你需要跑团、物品栏、地图面板和 DnD 风格的分支流程，请打开战役视图。</li>
                    </ol>
                `
            },
            {
                title: '故事、书籍与文件夹',
                bodyHtml: `
                    <ul>
                        <li><strong>故事</strong>是插件用来切换的顶层项目。</li>
                        <li><strong>书籍</strong>是故事内部的细分。</li>
                        <li>章节直接归属于书籍。</li>
                        <li>场景的所属书籍由其所在章节决定。</li>
                        <li>如果在章节或场景的文件夹路径中使用 <code>{bookName}</code>，文件会按书籍分开存放。如果不使用，书籍在逻辑上仍然存在，但文件会平铺在故事文件夹中。</li>
                        <li>自定义文件夹是高级的手动设置。插件只读取你配置的自定义路径，不会将旧的默认路径合并进来。</li>
                    </ul>
                `
            },
            {
                title: '写作、草稿与编译',
                bodyHtml: `
                    <ul>
                        <li>使用写作视图管理书籍、章节、场景和草稿顺序。</li>
                        <li>草稿决定场景顺序以及哪些内容参与编译。</li>
                        <li>编译流程可以使用可配置的内置步骤进行清理、排版和导出。</li>
                        <li>书籍用于组织结构，草稿用于输出成稿。</li>
                    </ul>
                `
            },
            {
                title: '时间线与甘特图',
                bodyHtml: `
                    <ul>
                        <li>事件支持里程碑、进度、依赖关系、闪回和闪前。</li>
                        <li>时间线模式最适合梳理先后顺序和规划分支。</li>
                        <li>甘特图模式最适合查看持续时间、重叠、依赖箭头和分组泳道。</li>
                        <li>你可以按人物、地点或团体分组，了解谁在何时身处何地。</li>
                    </ul>
                `
            },
            {
                title: '地图与战役面板',
                bodyHtml: `
                    <ul>
                        <li>地图可以是真实世界地图，也可以是基于图片的面板。</li>
                        <li>地点图钉、实体标记和父子地图导航都使用同一套地图系统。</li>
                        <li>战役面板复用图片地图，用于 DnD 风格的游玩、查看地点、拾取物品和场景移动。</li>
                        <li>SVG 面板支持两种模式：较小的文件直接叠加，较大的文件栅格化后分块显示。</li>
                    </ul>
                `
            },
            {
                title: '战役游玩与 DnD 功能',
                bodyHtml: `
                    <ul>
                        <li>战役会话会记录队伍成员、物品栏、状态、生命值、标记、已揭示的传说和派系声望。</li>
                        <li>场景可以包含分支和遭遇代码块，并设置物品、标记、传说和派系条件。</li>
                        <li>剧情物品可以触发高级效果，例如改变生命值、改变状态、切换场景、揭示传说和改变团体声望。</li>
                        <li>资料集条目构成知识层，团体构成派系压力层。</li>
                    </ul>
                `
            },
            {
                title: '图库、参考资料与人物卡',
                bodyHtml: `
                    <ul>
                        <li>图库支持导入单张或多张图片，并会实时同步受管理的上传文件夹。</li>
                        <li>参考资料、地点、人物和其他实体都可以链接到图库中的素材。</li>
                        <li>人物卡现在既有带样式的预设，也有基于 Markdown 或标注块的预设，可直接输出为笔记。</li>
                    </ul>
                `
            },
            {
                title: '模板与世界构建',
                bodyHtml: `
                    <ul>
                        <li>模板可以是内置的、基于笔记的或自定义的。</li>
                        <li>团体、文化、经济体、魔法体系、参考资料和资料集条目都是以笔记保存的实体。</li>
                        <li>团体笔记会同步到插件状态，因此手动编辑笔记不会让这些实体从界面中消失。</li>
                    </ul>
                `
            },
            {
                title: '常用命令',
                bodyHtml: `
                    <ul>
                        <li><code>Storyteller Suite: 打开仪表板</code></li>
                        <li><code>Storyteller Suite: 打开战役视图</code></li>
                        <li><code>Storyteller Suite: 打开时间轴面板</code></li>
                        <li><code>Storyteller Suite: 新建故事</code></li>
                        <li><code>Storyteller Suite: 编译稿件</code></li>
                        <li><code>Storyteller Suite: 生成人物卡</code></li>
                    </ul>
                `
            }
        ]
    };
}

export function getWhatsNewGuideZh(version: string): StorytellerGuideText {
    return {
        title: `${version} 新增内容`,
        introHtml: `
            <p>新年快乐！新的一年，新的我。这是我们迄今最大的一次更新。好吧，严格来说那是 2.0.0，不过管它呢，哈哈。</p>
            <p>今年大概会更专注于打磨插件里已有的东西：让故事文件夹的结构更灵活，让各项功能更好用，等等。</p>
            <p>呃，总之，下面是其余的更新亮点。</p>
        `,
        sections: [
            {
                title: '2.0.2 修复内容',
                bodyHtml: `
                    <ul>
                        <li>团体现在只会留在自己的故事里。之前它们会被复制到你当前打开的故事中，删除后还会再次出现。如果因此产生了重复的笔记，它们仍在你的仓库里，不需要的删掉即可。</li>
                        <li>时间线冲突应该不会再把活着的人物当成已死亡。重新运行<em>检测时间线冲突</em>即可清除旧结果。</li>
                        <li>在桌面端，笔记发生变化时，仪表板不会再丢失你的搜索内容。</li>
                        <li>在移动端，即使插件启动出现问题，也仍然可以进入插件设置。</li>
                        <li>较短的公元前日期可以正常使用了，<code>-335-01-02</code> 会被识别为公元前 335 年。</li>
                        <li>插件的按钮、菜单和设置现已完整翻译为中文、德语、西班牙语和法语。如果有读起来奇怪的地方，请告诉我。</li>
                    </ul>
                `
            },
            {
                title: '从 1.8 升级',
                bodyHtml: `
                    <ul>
                        <li><strong>时间线数据移入笔记。</strong>首次打开时间线时，会有对话框询问是否将纪元、轨道和分支从插件设置移到故事文件夹。使用 <code>Storyteller Suite: 撤销时间线笔记迁移</code> 可以将它们移回。</li>
                        <li><strong>滚动与缩放。</strong>鼠标滚轮现在用于滚动时间线，Shift + 滚轮用于缩放。触控板双指捏合也可以缩放。</li>
                        <li><strong>地图标记。</strong>地图上的实体标记现在是地图墨迹标记，位置与之前相同。</li>
                        <li><strong>手机和平板上的设置。</strong>Storyteller 的设置可以在 Android 和 iPad 上重新打开，以分区列表显示，点按即可进入。</li>
                    </ul>
                `
            },
            {
                title: '时间线',
                bodyHtml: `
                    <ul>
                        <li><strong>全新的时间线引擎。</strong>提供时序（横向或纵向）、甘特图和整页日历视图，支持拖动编辑，并可将整条时间线导出为图片。</li>
                        <li><strong>自定义历法。</strong>在“设置 → Storyteller Suite → 时间线”中选择<em>管理历法</em>，即可设计拥有自己的月份、闰年、纪元和节日的历法。</li>
                        <li><strong>主题。</strong>从工具栏选择主题，或使用<em>编辑主题…</em>更改颜色、字体、大小、连接线和背景图片，并实时预览。主题可以作为文件分享，并通过<em>从文件导入…</em>导入。</li>
                        <li><strong>图标。</strong>为事件和场景设置图标、显示封面图片，或开启<em>极简</em>，将事件绘制为图标节点。</li>
                        <li><strong>每个故事的“今天”。</strong>每个故事都可以有自己的“今天”：在缩放菜单中选择<em>为此故事设置今天…</em>。</li>
                        <li><strong>笔记中的时间线。</strong><code>Storyteller Suite: 插入时间线代码块</code> 可以在任意笔记中嵌入实时时间线。</li>
                        <li><strong>纪元、轨道和分支</strong>归属于各自的故事，分支会保留其分出之前的历史，<em>根据事件间隔检测</em>可以为你推荐纪元。</li>
                    </ul>
                `,
                images: [
                    { alt: '带有日期事件卡片的横向时间线', caption: '沿横向时间线排列带日期的事件。' },
                    { alt: '按月份排列事件的纵向时间线', caption: '在按月份组织的纵向视图中通读事件。' },
                    { alt: '带有地点泳道和事件依赖关系的甘特图时间线', caption: '在甘特图视图中按地点分组事件，并查看它们的依赖关系。' },
                ]
            },
            {
                title: '写作',
                bodyHtml: `
                    <ul>
                        <li><strong>场景梗概。</strong>写作列表现在显示每个场景的梗概，而不是第一行文字。看板卡片也会显示梗概，搜索也会查找其中的内容。</li>
                        <li>尚未归入章节的场景现在会显示在列表的<em>未分配场景</em>下。</li>
                    </ul>
                `,
                images: [
                    { alt: '故事看板写作视图', caption: '在故事看板上整理场景，写作仪表板会保持同步。' },
                ]
            },
            {
                title: '战役游玩',
                bodyHtml: `
                    <ul>
                        <li><strong>在地图上主持会话。</strong><code>Storyteller Suite: 打开战役视图</code> 会在故事地图上打开，队伍、当前场景、战斗和会话日志都触手可及。</li>
                        <li><strong>玩家屏幕。</strong><code>Storyteller Suite: 打开玩家屏幕</code> 向玩家显示地图、队伍和投票，并隐藏他们尚未发现的地点。</li>
                        <li><strong>Partylog 会话日志。</strong>快速输入栏会替你写入日志，并提供会话标题、会话结束和幕间对话框，以及导入和导出功能。</li>
                        <li><strong>战役状态。</strong>时钟、线索、队伍资源、战利品、派系和成长会在游玩过程中记录，遭遇也可以包含选择和标记。</li>
                        <li><strong>时间线上的战役。</strong>战役可以按世界内时间记录到时间线中自己的轨道上。</li>
                        <li><strong>世界日志。</strong><code>Storyteller Suite: 新建世界日志</code> 将世界构建的决定、未解决的问题和张力集中在一处。</li>
                    </ul>
                `,
                images: [
                    { alt: '显示队伍生命值和资源的战役地图', caption: '在地图上推进场景，同时记录队伍的生命值、资源和共享战利品。' },
                    { alt: '场景关系图与战役工具', caption: '在场景关系图上浏览分支场景，并直接开始游玩。' },
                ]
            },
            {
                title: '地图',
                bodyHtml: `
                    <ul>
                        <li><strong>地图墨迹。</strong><em>在地图上绘制</em>可以添加图章、线条、区域、形状、文字和手绘笔刷，支持图层和图例。</li>
                        <li><strong>叠加层与导出。</strong>支持 GeoJSON 和 GPX 叠加层，并可将图片地图导出为 PNG。</li>
                        <li><strong>子地图。</strong>地点标记提供<em>创建子地点</em>和<em>缩放到子地图</em>。</li>
                    </ul>
                `,
                images: [
                    { alt: '带有实体标记的奇幻世界地图', caption: '将人物、地点、事件和物品直接放到地图上。' },
                    { alt: '从世界到房间的地图层级', caption: '建立从世界到城市再到房间的地图层级，并通过导航路径返回。' },
                ]
            },
            {
                title: '人物、地点与自定义字段',
                bodyHtml: `
                    <ul>
                        <li><strong>自定义字段。</strong>在“设置 → Storyteller Suite → 对话框”中，可以为每种实体类型添加带类型的字段，并关闭不使用的字段或分区。</li>
                        <li><strong>更整洁的对话框。</strong>每个实体对话框都按可折叠的分区排列。</li>
                        <li><strong>导入已有笔记。</strong><code>Storyteller Suite: 将现有笔记导入为实体</code> 可以将它们转换为人物、地点、事件等，且不会删除任何内容。</li>
                        <li><strong>模板</strong>可以编辑、从文件导入，并在应用前调整。</li>
                        <li><strong>关系图谱。</strong>它会跟随故事主题，可按类型、团体、地点、文化或连接数着色，图例与画面一致，并能缩小以容纳任意布局。</li>
                    </ul>
                `,
                images: [
                    { alt: '按团体着色的人物关系图谱', caption: '按团体为人物着色，查看跨团体的关系。' },
                    { alt: '按连接数着色的人物关系图谱', caption: '按连接数为人物着色，找出故事中联系最多的人。' },
                ]
            }
        ]
    };
}
