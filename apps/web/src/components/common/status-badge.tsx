import type { GroupStatus } from '@wichteln/shared';
import { Badge } from '@/components/ui/badge';

const groupMap: Record<
  GroupStatus,
  {
    label: string;
    variant: 'default' | 'secondary' | 'outline' | 'destructive' | 'success' | 'warning';
  }
> = {
  OPEN: { label: 'Offen', variant: 'warning' },
  DRAWN: { label: 'Ausgelost', variant: 'success' },
  ARCHIVED: { label: 'Archiviert', variant: 'outline' },
  CANCELLED: { label: 'Abgebrochen', variant: 'destructive' },
};

export function GroupStatusBadge({ status }: { status: GroupStatus }) {
  const entry = groupMap[status];
  return <Badge variant={entry.variant}>{entry.label}</Badge>;
}
