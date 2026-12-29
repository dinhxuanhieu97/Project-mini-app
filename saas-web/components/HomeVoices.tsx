import { sampleVoices, voices } from '../content/home';
import { dictionary } from '../content/i18n';
import type { Locale } from '../content/i18n/locales';
import { BrushHeading } from './Brush';
import { VoiceSlider } from './VoiceSlider';

export function HomeVoices({ locale }: { locale: Locale }) {
  const { feedback } = dictionary(locale);
  const preview = voices.length === 0;
  // Nội dung mẫu không bao giờ ra trang thật.
  if (preview && process.env.NODE_ENV === 'production') return null;

  return (
    <section className="section home-voices">
      <div className="wrap">
        <div className="home-center" data-fade>
          <BrushHeading text={feedback} locale={locale} />
        </div>
        <VoiceSlider text={feedback.slider} entries={preview ? sampleVoices : voices} />
      </div>
    </section>
  );
}
