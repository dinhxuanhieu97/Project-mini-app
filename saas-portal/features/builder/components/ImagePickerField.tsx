'use client';
/** Ô ảnh trong khối của Builder: lưu URL của ảnh vào props của khối (S27). */
import { ImagePicker } from '../../../components/ui/MediaLibrary';

export function ImagePickerField({ label, value, onChange }: { label: string; value?: string; onChange: (url: string | undefined) => void }) {
  return <ImagePicker label={label} url={value} onPick={(m) => onChange(m?.url)} />;
}
