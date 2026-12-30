import { Pin as PinIcon, PinOff } from 'lucide-react';
import { useText } from '@/i18n/text';
import { IconButton } from '@/ui/IconButton';
import { usePins, type Pin } from './pins';
import { pinTexts } from './pins-texts';

export function PinButton({ pin }: { pin: Pin }) {
  const text = useText(pinTexts);
  const { isPinned, add, remove } = usePins();
  const pinned = isPinned(pin.kind, pin.id);
  const Icon = pinned ? PinOff : PinIcon;
  return (
    <IconButton
      label={pinned ? text.unpin : text.pin}
      aria-pressed={pinned}
      onClick={() => (pinned ? remove(pin.kind, pin.id) : add(pin))}
    >
      <Icon size={16} />
    </IconButton>
  );
}
