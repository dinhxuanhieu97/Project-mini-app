/**
 * Nút back của Zalo (S16). Zalo và Android gọi lịch sử trình duyệt khi người dùng bấm back; hết lịch sử thì thoát Mini App.
 * Điều hướng của runtime là ngăn xếp trong bộ nhớ (`navigation.ts`), nên cần một mục "chặn" trong lịch sử:
 * - đang ở màn con (độ sâu > 1): giữ đúng một mục chặn; bấm back → `popstate` → lùi một màn trong app;
 * - về Trang chủ bằng nút trong app: bỏ mục chặn (gọi `history.back()` và bỏ qua `popstate` do chính mình gây ra),
 *   để lần back tiếp theo thoát app như Zalo mong đợi.
 * Mã thuần, nhận `history` qua tham số để test được.
 */

export interface HistoryLike {
  pushState(data: unknown, unused: string): void;
  back(): void;
}

export interface BackGuard {
  /** Gọi sau mỗi lần ngăn xếp đổi, với độ sâu mới. */
  sync(depth: number): void;
  /** Gọi khi có `popstate`. Trả `true` nếu app phải lùi một màn. */
  onPop(depth: number): boolean;
}

export function createBackGuard(history: HistoryLike): BackGuard {
  let guarded = false;
  let ignore = 0;
  return {
    sync(depth) {
      if (depth > 1 && !guarded) {
        history.pushState({ rtGuard: true }, '');
        guarded = true;
      } else if (depth <= 1 && guarded) {
        guarded = false;
        ignore += 1;
        history.back();
      }
    },
    onPop(depth) {
      if (ignore > 0) {
        ignore -= 1;
        return false;
      }
      // Trình duyệt đã bỏ mục chặn. Màn con thì lùi; `sync` sau đó đặt lại mục chặn nếu vẫn còn màn con.
      guarded = false;
      return depth > 1;
    },
  };
}
