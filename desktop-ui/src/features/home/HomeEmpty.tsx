import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toggleDemoMode } from '@/api/demo';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { MarkFan } from '@/ui/Mark';
import { ObjectCard } from '@/ui/ObjectCard';
import { homeTexts } from './texts';

/** Shown when the household has no accounts yet: one calm object in the centre. */
export function HomeEmpty() {
  const text = useText(homeTexts);
  const navigate = useNavigate();
  const sample = useMutation(toggleDemoMode);

  return (
    <div className="grid min-h-[calc(100vh-8rem)] place-items-center px-6 py-12">
      <ObjectCard
        padding="lg"
        className="flex w-full max-w-[400px] flex-col items-center text-center"
      >
        <MarkFan surface="raised" className="mb-5">
          <InstitutionMark companyId="hapoalim" size={44} sticker surface="raised" />
          <InstitutionMark companyId="isracard" size={44} sticker surface="raised" />
          <InstitutionMark companyId="leumi" size={44} sticker surface="raised" />
        </MarkFan>

        <h2 className="text-heading text-ink">{text.startFirstAccount}</h2>

        <div className="mt-5 flex flex-col items-center gap-2">
          <Button
            variant="primary"
            size="lg"
            onClick={() => void navigate({ to: '/accounts', search: { add: 1 } })}
          >
            {text.addAccount}
          </Button>
          <Button
            variant="quiet"
            size="md"
            busy={sample.isPending}
            onClick={() => sample.mutate(true)}
          >
            {text.trySampleData}
          </Button>
        </div>
      </ObjectCard>
    </div>
  );
}
