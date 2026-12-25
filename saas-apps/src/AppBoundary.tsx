import { Component, type ReactNode } from 'react';
import { CRASH_KEY, clearableKeys, crashedAgain } from './crash';

const COPY = {
  title: 'Có lỗi xảy ra',
  body: 'Màn hình này chưa mở được. Giỏ hàng của bạn vẫn còn.',
  reload: 'Mở lại',
  again: 'Vẫn lỗi sau khi mở lại. Bạn có thể xóa giỏ hàng đang lưu trên máy rồi mở lại. Đơn đã đặt không bị mất.',
  clear: 'Xóa giỏ và mở lại',
};

/** Chỉ tải lại khi khách bấm, nên lỗi có lặp cũng không thành vòng tải lại. */
export class AppBoundary extends Component<{ children: ReactNode }, { failed: boolean; repeated: boolean }> {
  override state = { failed: false, repeated: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error('Mini App lỗi khi vẽ', error);
    // Bộ nhớ có thể bị chặn: khi đó coi như lỗi lần đầu.
    try {
      const repeated = crashedAgain(sessionStorage.getItem(CRASH_KEY), Date.now());
      sessionStorage.setItem(CRASH_KEY, String(Date.now()));
      this.setState({ repeated });
    } catch {
      /* bỏ qua */
    }
  }

  private clearAndReload = () => {
    try {
      clearableKeys(Object.keys(localStorage)).forEach((k) => localStorage.removeItem(k));
    } catch {
      /* bỏ qua */
    }
    window.location.reload();
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="rt-frame blk-root">
        <div className="rt-center rt-crash" role="alert">
          <h1 className="rt-error__title">{COPY.title}</h1>
          <p className="rt-error__body">{COPY.body}</p>
          <button type="button" className="blk-button" onClick={() => window.location.reload()}>
            {COPY.reload}
          </button>
          {this.state.repeated && (
            <>
              <p className="rt-error__body">{COPY.again}</p>
              <button type="button" className="rt-link" onClick={this.clearAndReload}>
                {COPY.clear}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }
}
