export interface Release {
  version: number;
  createdAt: string;
  published: boolean;
}

export const currentVersion = (releases: Release[]) => releases.find((release) => release.published)?.version;
