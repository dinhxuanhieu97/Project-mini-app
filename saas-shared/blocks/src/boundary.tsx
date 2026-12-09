import { Component, type ReactNode } from 'react';

interface Props {
  blockId: string;
  /** Đổi một trong các giá trị này thì thử vẽ lại (chủ shop sửa khối, hoặc nội dung vừa tải xong). */
  watch: readonly unknown[];
  children: ReactNode;
}

/** Một khối lỗi khi vẽ thì chỉ khối đó biến mất; các khối khác và thanh điều hướng vẫn dùng được. */
export class BlockBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error(`Khối "${this.props.blockId}" lỗi khi vẽ`, error);
  }

  override componentDidUpdate(prev: Props) {
    if (this.state.failed && this.props.watch.some((v, i) => v !== prev.watch[i])) this.setState({ failed: false });
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
