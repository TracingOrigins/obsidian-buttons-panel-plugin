import React from 'react';
import { setIcon, Menu } from 'obsidian';
import { t } from '@/utils/i18n';
import { getDoc, getWin, showMenu } from '@/utils/nativeInterface';
import type { InteractionMode } from '@/types';
import type { PanelViewType } from '@/utils/panelViewType';

interface NavIconButtonProps {
    icon: string;
    label: string;
    className?: string;
    isActive?: boolean;
    onClick: () => void;
}

/**
 * 按钮面板导航栏中的单个图标按钮（无下拉菜单）。
 * - 只关注 UI：图标 + 状态样式 + 点击回调
 * - 不直接依赖插件或配置对象
 */
function NavIconButton({
    icon,
    label,
    className = '',
    isActive,
    onClick,
}: NavIconButtonProps) {
    const buttonRef = React.useRef<HTMLDivElement | null>(null);

    React.useEffect(() => {
        if (buttonRef.current) {
            setIcon(buttonRef.current, icon);
        }
    }, [icon]);

    const classes = [
        'clickable-icon',
        'nav-action-button',
        className,
        isActive ? 'is-active' : '',
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <div
            ref={buttonRef}
            className={classes}
            aria-label={label}
            onClick={onClick}
        />
    );
}

// ---------------------------------------------------------------------------
// 下拉菜单按钮
// ---------------------------------------------------------------------------

interface MenuOption {
    icon: string;
    title: string;
    checked: boolean;
    onClick: () => void;
}

interface DropdownMenuController {
    /** 在 mousedown 捕获阶段快照"这次按下命中了哪个按钮、其菜单是否打开" */
    onPointerDown(evt: MouseEvent): void;
    toggle(
        key: string,
        factory: () => Menu,
        evt: MouseEvent,
        anchor: HTMLElement | null
    ): void;
}

/**
 * 创建组件内共享的下拉菜单控制器。
 *
 * 关键问题：Obsidian 原生菜单会在按钮 click 之前，先通过 mousedown 的
 * "点击外部关闭"把已打开的菜单关掉并触发 onHide。因此 click 时刻状态已被清空，
 * 任何基于 click 时刻状态的判断都会失效，"再次点击同一按钮又开一个菜单"。
 *
 * 解决方案：在 window 的 mousedown 捕获阶段（早于 Obsidian 的处理器）
 * 快照这次按下命中的按钮 key，以及当时该按钮的菜单是否处于打开状态：
 * - 同一按钮 + 按下时菜单是打开的 → click 时关闭并保持关闭；
 * - 其他按钮 / 菜单外空白 → click 时正常开新菜单。
 */
function createDropdownMenuController(): DropdownMenuController {
    let activeKey: string | null = null;
    let activeMenu: Menu | null = null;
    let pressedKey: string | null = null;
    let pressedMenuWasOpen = false;

    return {
        onPointerDown(evt: MouseEvent) {
            const target = evt.target;
            const el =
                target instanceof Element
                    ? target.closest<HTMLElement>('[data-bp-menu-key]')
                    : null;
            pressedKey = el?.dataset.bpMenuKey ?? null;
            pressedMenuWasOpen =
                pressedKey !== null && activeKey === pressedKey && activeMenu !== null;
        },

        toggle(key, factory, evt, anchor) {
            // 同一按钮且按下时其菜单是打开的 → 关闭并保持关闭，绝不开新菜单
            if (pressedKey === key && pressedMenuWasOpen) {
                pressedKey = null;
                pressedMenuWasOpen = false;
                const menu = activeMenu;
                activeMenu = null;
                activeKey = null;
                menu?.hide();
                return;
            }

            pressedKey = null;
            pressedMenuWasOpen = false;

            // 切换到其他按钮：关闭当前仍打开的菜单
            if (activeMenu) {
                const menu = activeMenu;
                activeMenu = null;
                activeKey = null;
                menu.hide();
            }

            const menu = factory();
            activeKey = key;
            activeMenu = menu;
            menu.onHide(() => {
                if (activeMenu === menu) {
                    activeMenu = null;
                    activeKey = null;
                }
            });
            showMenu(menu, evt, anchor);
        },
    };
}

interface DropdownButtonProps {
    icon: string;
    label: string;
    className?: string;
    menuKey: string;
    controller: DropdownMenuController;
    options: MenuOption[];
}

/**
 * 带下拉菜单的图标按钮。
 * 点击后在按钮下方弹出 Obsidian 原生 Menu：
 * - 每个选项左侧显示图标，右侧显示对勾表示当前选中状态；
 * - 选择后按钮图标同步切换为当前选项的图标。
 */
function DropdownButton({
    icon,
    label,
    className = '',
    menuKey,
    controller,
    options,
}: DropdownButtonProps) {
    const buttonRef = React.useRef<HTMLDivElement | null>(null);

    React.useEffect(() => {
        if (buttonRef.current) {
            setIcon(buttonRef.current, icon);
        }
    }, [icon]);

    React.useEffect(() => {
        const el = buttonRef.current;
        if (!el) return;
        // 捕获阶段监听，确保早于 Obsidian 菜单的"点击外部关闭"处理器执行
        const handler = (evt: MouseEvent) => controller.onPointerDown(evt);
        const win = el.win;
        win.addEventListener('mousedown', handler, true);
        return () => win.removeEventListener('mousedown', handler, true);
    }, [controller]);

    const handleClick = (e: React.MouseEvent) => {
        controller.toggle(
            menuKey,
            () => {
                const menu = new Menu();
                for (const opt of options) {
                    menu.addItem((item) => {
                        item
                            .setTitle(opt.title)
                            .setIcon(opt.icon)
                            .setChecked(opt.checked ? true : false)
                            .onClick(opt.onClick);
                    });
                }
                return menu;
            },
            e.nativeEvent,
            buttonRef.current
        );
    };

    return (
        <div
            ref={buttonRef}
            className={`clickable-icon nav-action-button ${className}`.trim()}
            aria-label={label}
            data-bp-menu-key={menuKey}
            onClick={handleClick}
        />
    );
}

// ---------------------------------------------------------------------------
// NavigationBar 主组件
// ---------------------------------------------------------------------------

export interface NavigationBarProps {
    /** 当前视图模式：list、tabs 或 folder */
    panelViewType: PanelViewType;
    /** 按钮样式：icon_left 或 icon_top */
    displayStyle: 'icon_left' | 'icon_top';
    /** 当前交互模式：locked / sort / edit */
    interactionMode: InteractionMode;
    /** 是否显示导航栏（由外层控制） */
    showTopNavBar?: boolean;
    /** 原生界面下强制展开搜索框（按钮由 ItemView.addAction 提供） */
    forceSearchOpen?: boolean;
    /** 视图切换回调，传入选中的视图类型 */
    onChangeView: (viewType: PanelViewType) => void;
    /** 样式切换回调，传入选中的显示样式 */
    onChangeStyle: (style: 'icon_left' | 'icon_top') => void;
    /** 交互模式切换回调 */
    onChangeInteractionMode: (mode: InteractionMode) => void;
    /** 打开设置回调 */
    onOpenSettings: () => void;
    /** 搜索关键字变化回调（仅内存过滤，不写入设置） */
    onSearchChange?: (query: string) => void;
}

/**
 * 按钮面板顶部导航栏（纯 UI 组件）。
 *
 * - 不直接访问 plugin 或 panelConfig
 * - 通过 props 接收当前状态和回调
 * - 由外层决定是否渲染（showTopNavBar）
 * - 视图/样式按钮使用 Obsidian 原生 Menu 弹出下拉选项
 */
export const NavigationBar: React.FC<NavigationBarProps> = ({
    panelViewType,
    displayStyle,
    interactionMode,
    showTopNavBar = true,
    forceSearchOpen = false,
    onChangeView,
    onChangeStyle,
    onChangeInteractionMode,
    onOpenSettings,
    onSearchChange,
}) => {
    if (!showTopNavBar) {
        return null;
    }

    const [isSearchOpen, setIsSearchOpen] = React.useState(forceSearchOpen);
    const [searchText, setSearchText] = React.useState('');
    const searchInputRef = React.useRef<HTMLInputElement | null>(null);
    const menuControllerRef = React.useRef<DropdownMenuController | null>(null);
    if (!menuControllerRef.current) {
        menuControllerRef.current = createDropdownMenuController();
    }
    const menuController = menuControllerRef.current;
    const rootRef = React.useRef<HTMLDivElement | null>(null);

    // 原生界面的 search action 通过派发事件通知搜索框开/关（action 元素由
    // ItemView.addAction 提供，不在本 React 树内，无法直接共享 state）。
    React.useEffect(() => {
        const doc = getDoc(rootRef.current);
        const handler = (event: Event) => {
            const detail = (event as CustomEvent<{ open?: boolean }>).detail;
            setIsSearchOpen(detail?.open ?? false);
            if (detail?.open) {
                getWin(rootRef.current).setTimeout(() => searchInputRef.current?.focus(), 0);
            } else {
                setSearchText('');
                onSearchChange?.('');
            }
        };
        doc.addEventListener('buttons-panel-search-toggle', handler);
        return () => doc.removeEventListener('buttons-panel-search-toggle', handler);
    }, [onSearchChange]);

    const handleSearchButtonClick = () => {
        setIsSearchOpen((prev) => {
            const next = !prev;

            if (!next) {
                // 关闭搜索时清空关键字
                setSearchText('');
                onSearchChange?.('');
            } else {
                // 打开搜索时自动聚焦输入框
                getWin(searchInputRef.current).setTimeout(() => {
                    searchInputRef.current?.focus();
                }, 0);
            }

            return next;
        });
    };

    const handleSearchInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const value = event.target.value;
        setSearchText(value);
        onSearchChange?.(value);
    };

    const handleClearSearch = () => {
        setSearchText('');
        onSearchChange?.('');
        searchInputRef.current?.focus();
    };

    // ---- 按钮图标：根据当前模式动态变化 ----
    const viewIconMap: Record<PanelViewType, string> = {
        list: 'list',
        tabs: 'tabs',
        folder: 'folder',
    };
    const viewLabelMap: Record<PanelViewType, string> = {
        list: t('list_view'),
        tabs: t('tabs_view'),
        folder: t('folder_view'),
    };
    // 按钮图标固定，不随当前选项变化
    const viewIcon = 'layers';
    const styleIcon = 'palette';
    const interactionIcon = 'settings-2';

    // ---- 视图模式下拉选项 ----
    const viewTypes: PanelViewType[] = ['list', 'tabs', 'folder'];
    const viewOptions: MenuOption[] = viewTypes.map((vt) => ({
        icon: viewIconMap[vt],
        title: viewLabelMap[vt],
        checked: panelViewType === vt,
        onClick: () => onChangeView(vt),
    }));

    // ---- 样式下拉选项 ----
    // 文件夹视图只显示"图标在上"
    const isFolder = panelViewType === 'folder';
    const styleOptions: MenuOption[] = isFolder
        ? [
              {
                  icon: 'layout-panel-top',
                  title: t('icon_top'),
                  checked: true,
                  onClick: () => {}, // 文件夹视图强制 icon_top，不允许切换
              },
          ]
        : [
              {
                  icon: 'layout-panel-left',
                  title: t('icon_left'),
                  checked: displayStyle === 'icon_left',
                  onClick: () => onChangeStyle('icon_left'),
              },
              {
                  icon: 'layout-panel-top',
                  title: t('icon_top'),
                  checked: displayStyle === 'icon_top',
                  onClick: () => onChangeStyle('icon_top'),
              },
          ];

    // ---- 交互模式下拉选项 ----
    const interactionOptions: MenuOption[] = [
        {
            icon: 'lock',
            title: t('interaction_locked'),
            checked: interactionMode === 'locked',
            onClick: () => onChangeInteractionMode('locked'),
        },
        {
            icon: 'arrow-up-down',
            title: t('interaction_sort'),
            checked: interactionMode === 'sort',
            onClick: () => onChangeInteractionMode('sort'),
        },
        {
            icon: 'pencil',
            title: t('interaction_edit'),
            checked: interactionMode === 'edit',
            onClick: () => onChangeInteractionMode('edit'),
        },
    ];

    // ---- 按钮名称固定为分类名 ----
    const viewLabel = t('native_menu_view');
    const styleLabel = t('native_menu_style');
    const interactionLabel = t('native_menu_interaction');

    // ---- 搜索输入区占位文字 ----
    const searchPlaceholder = t('search_placeholder') || '输入并开始搜索…';

    return (
        <>
            <div className="nav-buttons-container" ref={rootRef}>
                <NavIconButton
                    icon="search"
                    label={t('search') || '筛选'}
                    className="search-btn"
                    isActive={isSearchOpen}
                    onClick={handleSearchButtonClick}
                />
                <DropdownButton
                    icon={viewIcon}
                    label={viewLabel}
                    className="view-btn"
                    menuKey="view"
                    controller={menuController}
                    options={viewOptions}
                />
                <DropdownButton
                    icon={styleIcon}
                    label={styleLabel}
                    className="style-btn"
                    menuKey="style"
                    controller={menuController}
                    options={styleOptions}
                />
                <DropdownButton
                    icon={interactionIcon}
                    label={interactionLabel}
                    className="edit-mode-btn"
                    menuKey="edit-mode"
                    controller={menuController}
                    options={interactionOptions}
                />
                <NavIconButton
                    icon="settings"
                    label={t('buttons_panel_options')}
                    className="settings-btn"
                    onClick={onOpenSettings}
                />
            </div>
            {isSearchOpen && (
                <div className="search-input-container">
                    <input
                        ref={searchInputRef}
                        type="search"
                        spellCheck={false}
                        enterKeyHint="search"
                        placeholder={searchPlaceholder}
                        value={searchText}
                        onChange={handleSearchInputChange}
                    />
                    {searchText && (
                        <div
                            className="search-input-clear-button"
                            aria-label={t('clear_search') || '清除搜索'}
                            onClick={handleClearSearch}
                        />
                    )}
                </div>
            )}
        </>
    );
};

