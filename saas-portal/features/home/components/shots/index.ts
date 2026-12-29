/// <reference types="next/image-types/global" />
import type { StaticImageData } from 'next/image';
import type { Slide } from '../../lib/home';
import spa from './mau-spa.webp';
import fashion from './mau-thoi-trang.webp';
import food from './mau-fnb.webp';
import market from './mau-sieu-thi-mini.webp';
import sports from './mau-the-thao.webp';
import parts from './mau-linh-kien-dien-tu.webp';
import rice from './mau-gao-dong-que.webp';
import essentials from './mau-tiem-som-mai.webp';

export const shots: Record<Slide, StaticImageData> = {
  spa, 'thoi-trang': fashion, fnb: food, 'sieu-thi-mini': market,
  'the-thao': sports, 'linh-kien-dien-tu': parts, 'gao-dong-que': rice, 'tiem-som-mai': essentials,
};
