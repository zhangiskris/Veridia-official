import { Globe2 } from 'lucide-react';
import { useAllies } from '../lib/api';
import { formatDate } from '../lib/utils';
import { FadeUp } from '../components/FadeUp';
import { EmptyState, LoadingState, PageHeading } from '../components/States';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';

export function AlliesPage() {
  const allies = useAllies();

  return (
    <div>
      <PageHeading
        eyebrow="Diplomacy"
        title="邦交國"
        description="與虛境民主共和國建立外交關係的國家，及各自的簽證狀態。"
      />
      {allies.isPending ? (
        <LoadingState label="載入邦交資訊中…" />
      ) : allies.items.length === 0 ? (
        <EmptyState
          offline={allies.isError}
          title="尚無邦交國資料"
          description={
            allies.isError
              ? '暫時無法連線到外交 API，稍後再回來查看。'
              : '建交國家公布後會列在這裡。'
          }
        />
      ) : (
        <FadeUp>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {allies.items.map((relation) => {
                const visa = relation.visaStatus ?? relation.status;
                const established = formatDate(relation.establishedAt);
                return (
                  <li
                    key={relation.id}
                    className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-bg/60 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex w-14 shrink-0 items-start justify-center">
                        {relation.flagImage ? (
                          <img
                            src={relation.flagImage}
                            alt={`${relation.countryName ?? relation.country ?? ''}國旗`}
                            className="h-8 w-auto max-w-14 rounded-sm border border-line object-contain"
                            loading="lazy"
                          />
                        ) : (
                          <Globe2 className="mt-1 size-5 shrink-0 text-neon" aria-hidden />
                        )}
                      </span>
                      <div>
                        <p className="font-heading font-semibold">
                          {relation.countryName ?? relation.country}
                          {relation.countryEn ? (
                            <span className="ml-2 font-mono text-xs font-normal text-muted">
                              {relation.countryEn}
                            </span>
                          ) : null}
                        </p>
                        {[established ? `建交於 ${established}` : null, relation.note]
                          .filter(Boolean)
                          .map((line) => (
                            <p key={line} className="mt-0.5 text-sm text-muted">
                              {line}
                            </p>
                          ))}
                      </div>
                    </div>
                    {visa ? (
                      <Badge className="self-start sm:self-center">{visa}</Badge>
                    ) : (
                      <Badge variant="secondary" className="self-start sm:self-center">
                        簽證狀態未公布
                      </Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </FadeUp>
      )}
    </div>
  );
}
