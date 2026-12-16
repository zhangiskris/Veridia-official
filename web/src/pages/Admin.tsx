import { Construction } from 'lucide-react';
import { FadeUp } from '../components/FadeUp';
import { PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';

export function AdminPage() {
  return (
    <div>
      <PageHeading eyebrow="Admin" title="管理後台" />
      <FadeUp>
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <Construction className="size-8 text-neon" aria-hidden />
          <p className="font-heading text-xl font-bold">後台建置中</p>
          <Badge>Phase 2+</Badge>
          <p className="max-w-md text-sm leading-relaxed text-muted">
            管理後台將於 Phase 2 起陸續開放，包含公告、百科、邦交與表單管理。目前請先透過既有管道維護內容。
          </p>
        </Card>
      </FadeUp>
    </div>
  );
}
