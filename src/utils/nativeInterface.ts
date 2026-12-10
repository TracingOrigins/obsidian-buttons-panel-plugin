import type { Menu } from 'obsidian';

/**
 * Obsidian 1.16.0+ 原生界面（Native interface）适配工具。
 *
 * 设计原则：桌面端与普通移动端行为完全不变。
 * - 所有分支只在 body.has-native-chrome 时生效；
 * - 菜单默认仍交由 Obsidian 决定（原生界面下自动为原生菜单）。
 */

/** 取元素所属的 document，避免 settings/sidebar 独立 document 下用错全局对象 */
export function getDoc(anchor?: Node | null): Document {
    return anchor?.doc ?? activeDocument;
}

/** 取元素所属的 window */
export function getWin(anchor?: Node | null): Window {
    return anchor?.win ?? activeWindow;
}

/** 是否启用了原生界面（1.16.0+，手机布局） */
export function hasNativeChrome(anchor?: Node | null): boolean {
    return getDoc(anchor).body.classList.contains('has-native-chrome');
}

/** 在元素所属 document 上派发面板事件 */
export function dispatchPanelEvent(
    anchor: Node | null | undefined,
    name: string,
    detail?: unknown
): void {
    const event =
        detail === undefined
            ? new CustomEvent(name)
            : new CustomEvent(name, { detail });
    getDoc(anchor).dispatchEvent(event);
}

type MenuWithNativeToggle = Menu & {
    setUseNativeMenu?: (useNativeMenu: boolean) => Menu;
};

/** 菜单定位模式：event 跟随事件/锚点；bottom-right 锚定到原生"更多"按钮所在的右下角区域 */
export type MenuPositionMode = 'event' | 'bottom-right';

/**
 * 显示菜单。
 *
 * - 桌面端 / 未启用原生界面：保持 showAtMouseEvent 原行为，零影响。
 * - 原生界面：使用 showAtPosition 并显式传入元素所属 document，
 *   避免原生 sheet / 侧栏独立 document 中定位错误。
 *
 * @param forceDomMenu 插件依赖自定义菜单 CSS/DOM 时传 true，
 *                     通过 setUseNativeMenu(false) 强制 DOM 菜单（默认 false）。
 * @param positionMode 原生界面下的定位模式。默认 event 跟随事件/锚点；
 *                     bottom-right 锚定到原生"更多"按钮所在的右下角。
 */
export function showMenu(
    menu: Menu,
    evt: MouseEvent | KeyboardEvent,
    anchor?: Node | null,
    forceDomMenu = false,
    positionMode: MenuPositionMode = 'event'
): void {
    if (forceDomMenu) {
        // typings 仍标注为 desktop-only，但 1.16.0 catalyst 移动端已生效，
        // 因此做特性检测以兼容旧版本。
        const menuWithToggle = menu as MenuWithNativeToggle;
        if (typeof menuWithToggle.setUseNativeMenu === 'function') {
            menuWithToggle.setUseNativeMenu(false);
        }
    }

    if (hasNativeChrome(anchor) || !('clientX' in evt)) {
        const position =
            positionMode === 'bottom-right'
                ? getBottomRightPosition(anchor)
                : getEventPosition(evt, anchor);
        menu.showAtPosition(position, getDoc(anchor));
    } else {
        menu.showAtMouseEvent(evt);
    }
}

/**
 * 原生界面下把菜单锚定到视口右下角。
 *
 * 原生界面的一级"更多选项"菜单由 Obsidian 在右下角按钮处原生渲染，
 * 而由插件自建的二级菜单拿不到该按钮的坐标（菜单项点击事件的 clientX/clientY 为 0，
 * addAction 创建的 header 元素又是隐藏的，rect 也为 0）。把坐标设为视口右下角，
 * 交给 Obsidian 的边界翻转逻辑处理，菜单就会像一级菜单一样从右下角向上弹出。
 */
function getBottomRightPosition(anchor?: Node | null): { x: number; y: number } {
    const win = getWin(anchor);
    return { x: win.innerWidth, y: win.innerHeight };
}

/** 从事件或锚点元素计算菜单定位坐标，兼容键盘触发的子菜单项 */
function getEventPosition(
    evt: MouseEvent | KeyboardEvent,
    anchor?: Node | null
): { x: number; y: number } {
    if ('clientX' in evt && (evt.clientX !== 0 || evt.clientY !== 0)) {
        return { x: evt.clientX, y: evt.clientY };
    }
    if (anchor && 'getBoundingClientRect' in anchor) {
        const rect = (anchor as Element).getBoundingClientRect();
        return { x: rect.left, y: rect.bottom };
    }
    return { x: 0, y: 0 };
}
