import { HomePage } from '../../components/HomePage';
import { homeMetadata } from '../../content/metadata';

export const metadata = homeMetadata('vi');

export default function Home() {
  return <HomePage locale="vi" />;
}
