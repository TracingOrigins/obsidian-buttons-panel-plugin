import { Menu, MenuItem, App } from 'obsidian';
import { CategoryEditModal } from '@/components/modal/CategoryEditModal';
import { CategoryDeleteModal } from '@/components/modal/CategoryDeleteModal';
import { t } from '@/utils/i18n';
import { getDoc, showMenu } from '@/utils/nativeInterface';
import type { CategoryConfig, ButtonsPanelPlugin } from '@/types';

/**
 * 创建分类右键菜单处理函数
 */
export function createCategoryMenuHandler(
    category: CategoryConfig,
    categories: CategoryConfig[],
    plugin: ButtonsPanelPlugin,
    app: App
): (e: MouseEvent) => void {
    return (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();

        const anchor = (e.currentTarget as HTMLElement | null) ?? null;
        const doc = getDoc(anchor);
        const menu = new Menu();

        menu.addItem((item: MenuItem) => {
            item.setTitle(t('edit'))
                .setIcon('pencil')
                .onClick(() => {
                    new CategoryEditModal(app, plugin, category, () => {
                        void plugin.saveSettings();
                        doc.dispatchEvent(new CustomEvent('buttons-panel-refresh'));
                    }).open();
                });
        });

        menu.addItem((item: MenuItem) => {
            item.setTitle(t('copy') || '复制')
                .setIcon('copy')
                .onClick(() => {
                    void (async () => {
                        const newCategory: CategoryConfig = {
                            ...category,
                            id: Date.now().toString(),
                            name: `${category.name}`,
                            order: categories.length,
                            buttons: category.buttons.map((btn) => ({
                                ...btn,
                                id: Date.now().toString() + Math.random(),
                                actions: btn.actions?.map((action) => ({ ...action })) ?? [],
                            })),
                        };
                        plugin.settings.categories.push(newCategory);
                        await plugin.saveSettings();
                        doc.dispatchEvent(new CustomEvent('buttons-panel-refresh'));
                    })();
                });
        });

        menu.addItem((item: MenuItem) => {
            item.setTitle(t('delete') || '删除')
                .setIcon('trash')
                .onClick(() => {
                    new CategoryDeleteModal(app, plugin, category, () => {
                        doc.dispatchEvent(new CustomEvent('buttons-panel-refresh'));
                    }).open();
                });
        });

        showMenu(menu, e, anchor);
    };
}
