import { z } from 'zod';
import { BLOCK_DEFINITIONS, BlockType, RawBlock, isBlockType } from './blocks';
import { HexColor, ImageUrl, ShadowLevel, ShortText, SystemPage } from './primitives';

export const Theme = z
  .object({
    primaryColor: HexColor,
    textColor: HexColor.default('#0f172a'),
    backgroundColor: HexColor.default('#ffffff'),
    radius: z.number().int().min(0).max(24).default(12),
    logoUrl: ImageUrl.optional(),
  })
  .strict();

/** Kiểu thanh menu. Không có mặc định: cấu hình cũ giữ nguyên, để trống thì theo CSS của runtime. */
export const NavStyle = z
  .object({
    /** Gạch chân, nút giữa nổi, nút giữa lõm, biểu tượng đậm, viên thuốc (S401, S402). Nút giữa chỉ vẽ khi số mục lẻ, hoặc số mục chẵn có nút chat đứng giữa (S459). */
    shape: z.enum(['underline', 'raised', 'notch', 'solid', 'pill']).optional(),
    background: HexColor.optional(),
    color: HexColor.optional(),
    activeColor: HexColor.optional(),
    activeBackground: HexColor.optional(),
    activeRadius: z.number().int().min(0).max(32).optional(),
    radius: z.number().int().min(0).max(32).optional(),
    margin: z.number().int().min(0).max(24).optional(),
    border: z.boolean().optional(),
    shadow: ShadowLevel.optional(),
    labelSize: z.number().int().min(10).max(16).optional(),
    iconSize: z.number().int().min(16).max(28).optional(),
  })
  .strict();
export type NavStyle = z.infer<typeof NavStyle>;

/** Kiểu có nút ở giữa. */
export const hasNavCenter = (style: NavStyle | undefined) => style?.shape === 'raised' || style?.shape === 'notch';

/** Vị trí nút giữa của thanh menu; `null` là kiểu này không có hoặc số mục chẵn nên không có mục ở giữa. */
export function navCenter(nav: { items: readonly unknown[]; style?: NavStyle }): number | null {
  return hasNavCenter(nav.style) && nav.items.length >= 3 && nav.items.length % 2 === 1 ? (nav.items.length - 1) / 2 : null;
}

/** Bật chat và số mục chẵn thì nút chat đứng giữa thanh menu, thay cho nút nổi ở góc (S459). */
export const chatInNavCenter = (nav: { items: readonly unknown[]; style?: NavStyle }, miniChat: boolean) =>
  miniChat && hasNavCenter(nav.style) && nav.items.length % 2 === 0;

export const Navigation = z
  .object({
    showLabels: z.boolean().default(true),
    items: z
      .array(z.object({ page: SystemPage, label: ShortText.min(1).max(20) }).strict())
      .min(2)
      .max(5)
      .refine((items) => new Set(items.map((i) => i.page)).size === items.length, 'Mỗi trang chỉ xuất hiện một lần'),
    style: NavStyle.optional(),
  })
  .strict()
  .refine((n) => n.items.some((i) => i.page === 'home'), 'Thanh điều hướng phải có Trang chủ');

export const PageBackground = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('color'), color: HexColor }),
  z.object({ kind: z.literal('gradient'), from: HexColor, to: HexColor }),
  z.object({ kind: z.literal('image'), url: ImageUrl }),
  z.object({ kind: z.literal('none') }),
]);

export const CONFIG_SCHEMA_VERSION = 1 as const;

export const AppConfig = z
  .object({
    schemaVersion: z.literal(CONFIG_SCHEMA_VERSION),
    theme: Theme,
    navigation: Navigation,
    pages: z
      .object({
        home: z
          .object({
            background: PageBackground.default({ kind: 'none' }),
            blocks: z.array(RawBlock).max(50),
          })
          .strict(),
      })
      .strict(),
    features: z
      .object({ miniChat: z.boolean().default(false), miniGame: z.boolean().default(false) })
      .strict()
      .default({ miniChat: false, miniGame: false }),
  })
  .strict();
export type AppConfig = z.infer<typeof AppConfig>;
export type AppConfigInput = z.input<typeof AppConfig>;

/**
 * Tập khối mà mỗi phiên bản runtime (đã được Zalo thẩm định) hỗ trợ.
 * Config chỉ được chọn trong tập này: không bật tính năng chưa thẩm định (ADR-001 D2).
 */
export const RUNTIME_CAPABILITIES: Record<number, { blocks: readonly BlockType[]; features: readonly ('miniChat' | 'miniGame')[]; linkActions: readonly ('call')[] }> = {
  1: {
    blocks: [
      'header', 'banner', 'quick_actions', 'category_grid', 'product_grid', 'service_grid',
      'promotion', 'cta_oa', 'news', 'benefits', 'partners', 'membership', 'cta',
    ],
    // miniChat: nút chat với Zalo OA (S186). Runtime v1 chưa được duyệt lần nào nên gộp vào v1.
    features: ['miniChat'],
    linkActions: ['call'],
  },
};

export interface ConfigIssue {
  path: (string | number)[];
  message: string;
}

export type ValidationResult =
  | { ok: true; config: AppConfig }
  | { ok: false; issues: ConfigIssue[] };

function zodIssues(err: z.ZodError, prefix: (string | number)[] = []): ConfigIssue[] {
  return err.issues.map((i) => ({
    path: [...prefix, ...i.path.filter((p): p is string | number => typeof p !== 'symbol')],
    message: i.message,
  }));
}

/**
 * Kiểm tra đầy đủ: cấu trúc chung → từng khối (loại, biến thể, props) → id khối không trùng
 * → (tùy chọn) tương thích với phiên bản runtime.
 */
export function validateAppConfig(input: unknown, opts: { runtimeVersion?: number } = {}): ValidationResult {
  const base = AppConfig.safeParse(input);
  if (!base.success) return { ok: false, issues: zodIssues(base.error) };

  const config = base.data;
  const issues: ConfigIssue[] = [];
  const seen = new Set<string>();

  config.pages.home.blocks.forEach((block, idx) => {
    const path = ['pages', 'home', 'blocks', idx];
    if (seen.has(block.id)) issues.push({ path: [...path, 'id'], message: `Trùng id khối "${block.id}"` });
    seen.add(block.id);

    if (!isBlockType(block.type)) {
      issues.push({ path: [...path, 'type'], message: `Loại khối không hỗ trợ: "${block.type}"` });
      return;
    }
    const def = BLOCK_DEFINITIONS[block.type];
    if (!(def.variants as readonly string[]).includes(block.variant)) {
      issues.push({ path: [...path, 'variant'], message: `Biến thể "${block.variant}" không có cho khối "${block.type}"` });
    }
    const props = def.props.safeParse(block.props);
    if (!props.success) issues.push(...zodIssues(props.error, [...path, 'props']));
    else block.props = props.data as Record<string, unknown>;
  });

  if (opts.runtimeVersion !== undefined) {
    const cap = RUNTIME_CAPABILITIES[opts.runtimeVersion];
    if (!cap) {
      issues.push({ path: [], message: `Không biết runtime phiên bản ${opts.runtimeVersion}` });
    } else {
      config.pages.home.blocks.forEach((block, idx) => {
        if (isBlockType(block.type) && !cap.blocks.includes(block.type)) {
          issues.push({
            path: ['pages', 'home', 'blocks', idx, 'type'],
            message: `Runtime v${opts.runtimeVersion} chưa hỗ trợ khối "${block.type}"`,
          });
        }
      });
      (['miniChat', 'miniGame'] as const).forEach((f) => {
        if (config.features[f] && !cap.features.includes(f)) {
          issues.push({ path: ['features', f], message: `Runtime v${opts.runtimeVersion} chưa hỗ trợ ${f}` });
        }
      });
    }
  }

  return issues.length ? { ok: false, issues } : { ok: true, config };
}
