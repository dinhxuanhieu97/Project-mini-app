/** Tình trạng cài đặt của cửa hàng, cho khung "Các bước bắt đầu" trên Portal. */
export interface SetupStatus {
  services: number;
  products: number;
  /** Mục nội dung chép từ mẫu chưa được thay đổi thực sự hoặc xóa. */
  sampleLeft: number;
  published: boolean;
  bookingEnabled: boolean;
  bankAccount: boolean;
  emailEnabled: boolean;
  hidden: boolean;
}
