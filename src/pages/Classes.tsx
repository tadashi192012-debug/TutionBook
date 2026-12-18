import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Layers, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Field, Input } from '../components/ui/Field';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { BatchModal } from '../components/classes/QuickAddModals';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import { deleteBatch, deleteClass, renameClass } from '../lib/repo';
import { formatMoney } from '../lib/money';
import type { Batch, TuitionClass } from '../lib/types';

export default function Classes() {
  const { toast } = useApp();

  const [renaming, setRenaming] = useState<TuitionClass | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [batchModal, setBatchModal] = useState<{
    open: boolean;
    classId?: string;
    batch?: Batch | null;
  }>({ open: false });
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'class'; id: string; name: string } | { kind: 'batch'; id: string; name: string } | null
  >(null);


  const data = useLiveQuery(async () => {
    const [classes, batches, students] = await Promise.all([
      db.classes.toArray(),
      db.batches.toArray(),
      db.students.toArray(),
    ]);
    return { classes, batches, students };
  }, []);

  const stats = useMemo(() => {
    const classCounts = new Map<string, number>();
    const batchCounts = new Map<string, number>();
    const feesByClass = new Map<string, number>();
    for (const student of data?.students ?? []) {
      if (student.status !== 'active') continue;
      if (student.classId) {
        classCounts.set(student.classId, (classCounts.get(student.classId) ?? 0) + 1);
        feesByClass.set(
          student.classId,
          (feesByClass.get(student.classId) ?? 0) + student.monthlyFee,
        );
      }
      if (student.batchId) batchCounts.set(student.batchId, (batchCounts.get(student.batchId) ?? 0) + 1);
    }
    return { classCounts, batchCounts, feesByClass };
  }, [data?.students]);



  if (!data) return <div className="h-64 animate-pulse rounded-xl border border-line bg-surface" />;

  return (
    <div>
      <PageHeader
        title="Classes & batches"
        description="Classes group your students. Batches are the time slots inside a class."
      />

      {data.classes.length === 0 ? (
        <Card>
          <EmptyState
            icon={Layers}
            title="No classes yet"
            description="Create a class above, then add batches for each time slot. You can also leave students without a class — the spreadsheet still works."
          />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.classes.map((row) => {
            const batches = data.batches.filter((batch) => batch.classId === row.id);
            const count = stats.classCounts.get(row.id) ?? 0;
            return (
              <Card key={row.id}>
                <CardHeader
                  title={row.name}
                  subtitle={`${count} active student${count === 1 ? '' : 's'} · ${formatMoney(
                    stats.feesByClass.get(row.id) ?? 0,
                  )} monthly`}
                  action={
                    <div className="flex items-center gap-0.5">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Rename ${row.name}`}
                        title="Rename class"
                        onClick={() => {
                          setRenaming(row);
                          setRenameValue(row.name);
                        }}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Delete ${row.name}`}
                        title="Delete class"
                        onClick={() => setDeleteTarget({ kind: 'class', id: row.id, name: row.name })}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                  }
                />
                <CardBody className="space-y-2">
                  {batches.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-line px-3 py-3 text-center text-[12px] text-muted">
                      No batches yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line rounded-lg border border-line">
                      {batches.map((batch) => (
                        <li key={batch.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-ink">{batch.name}</p>
                            <p className="truncate text-[11px] text-muted">
                              {batch.schedule || 'No schedule set'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <Badge tone="neutral">
                              <Users className="size-2.5" aria-hidden />
                              {stats.batchCounts.get(batch.id) ?? 0}
                            </Badge>
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label={`Edit ${batch.name}`}
                              onClick={() => setBatchModal({ open: true, classId: row.id, batch })}
                            >
                              <Pencil className="size-3" aria-hidden />
                            </Button>
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label={`Delete ${batch.name}`}
                              onClick={() =>
                                setDeleteTarget({ kind: 'batch', id: batch.id, name: batch.name })
                              }
                            >
                              <Trash2 className="size-3" aria-hidden />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  <Button
                    size="sm"
                    variant="primary"
                    className="w-full"
                    onClick={() => setBatchModal({ open: true, classId: row.id, batch: null })}
                  >
                    <Plus className="size-3.5" aria-hidden />
                    Add batch
                  </Button>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        title="Rename class"
        size="sm"
        footer={
          <>
            <Button onClick={() => setRenaming(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!renaming) return;
                try {
                  await renameClass(renaming.id, renameValue);
                  toast('Class renamed.');
                  setRenaming(null);
                } catch (error) {
                  toast(error instanceof Error ? error.message : 'Rename failed.', 'error');
                }
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Field label="Class name" htmlFor="rename-class">
          <Input
            id="rename-class"
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            data-autofocus
          />
        </Field>
      </Modal>

      <BatchModal
        open={batchModal.open}
        onClose={() => setBatchModal({ open: false })}
        classId={batchModal.classId}
        lockClass={Boolean(batchModal.classId)}
        batch={batchModal.batch ?? null}
      />


      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        danger
        title={deleteTarget?.kind === 'class' ? 'Delete this class?' : 'Delete this batch?'}
        confirmLabel="Delete"
        body={
          deleteTarget && deleteTarget.kind === 'class' ? (
            <>
              <strong>{deleteTarget.name}</strong> and its batches will be deleted. Students stay in the
              spreadsheet but lose their class and batch.
            </>
          ) : (
            <>
              <strong>{deleteTarget?.name}</strong> will be deleted. Students keep their class but lose
              this batch.
            </>
          )
        }
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            if (deleteTarget.kind === 'class') await deleteClass(deleteTarget.id);
            else await deleteBatch(deleteTarget.id);
            toast(deleteTarget.kind === 'class' ? 'Class deleted.' : 'Batch deleted.');
          } catch (error) {
            toast(error instanceof Error ? error.message : 'Delete failed.', 'error');
          }
        }}
      />
    </div>
  );
}
