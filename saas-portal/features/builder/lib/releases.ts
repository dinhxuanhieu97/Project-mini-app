export interface Release {
  version: number;
  createdAt: string;
  published: boolean;
}

export const currentVersion = (releases: Release[]) => releases.find((release) => release.published)?.version;

export const RELEASE_CHANGED = 'Bản web vừa được thay đổi ở nơi khác. Hãy kiểm tra số phiên bản rồi xác nhận lại.';
export const RELEASE_DRAFT_CONFLICT = 'Chưa xuất bản vì bản nháp vừa được sửa ở nơi khác. Hãy tải bản nháp mới nhất, kiểm tra lại rồi xác nhận xuất bản.';
