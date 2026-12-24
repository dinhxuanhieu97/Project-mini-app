import { chatInNavCenter, hasNavCenter, navCenter } from '@saas/schema';
import { findTemplate, TEMPLATES, templateConfig } from './catalog';
import { NAV_SHAPES } from './nav-shapes';

describe('kiểu thanh menu của mẫu', () => {
  it('mã trong bảng đều là mẫu có thật', () => {
    expect(Object.keys(NAV_SHAPES).filter((slug) => !findTemplate(slug))).toEqual([]);
  });

  it('mẫu có kiểu nút giữa thì thanh có số mục lẻ hoặc có nút chat ở giữa, để nút giữa được vẽ', () => {
    const lost = TEMPLATES.filter((t) => {
      const nav = templateConfig(t, t.name).navigation;
      if (chatInNavCenter(nav, !!t.miniChat)) return false;
      return hasNavCenter(nav.style) && navCenter(nav) === null;
    });
    expect(lost.map((t) => t.slug)).toEqual([]);
  });
});
