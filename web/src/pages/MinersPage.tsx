import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import type { MinerRow } from "@shared/types";
import {
  addMiner,
  getMiners,
  refresh,
  removeMiner,
  updateMiner,
} from "../api/client";
import { MinerTable } from "../components/MinerTable";
import {
  InlineError,
  PageHeader,
  SectionCard,
  Skeleton,
  cn,
} from "../components/ui";
import { apiErrorMessage, useI18n } from "../i18n";

export function MinersPage() {
  const { t, lang } = useI18n();
  const queryClient = useQueryClient();
  const minersQuery = useQuery({
    queryKey: ["miners", "all"],
    queryFn: () => getMiners(true),
  });

  const [address, setAddress] = useState("");
  const [label, setLabel] = useState("");
  const [addPending, setAddPending] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [editing, setEditing] = useState<MinerRow | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [busyAddress, setBusyAddress] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshPending, setRefreshPending] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["miners"] }),
      queryClient.invalidateQueries({ queryKey: ["overview"] }),
      queryClient.invalidateQueries({ queryKey: ["status"] }),
    ]);
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!address.trim() || addPending) return;
    setAddPending(true);
    setAddError(null);
    try {
      await addMiner(address.trim(), label.trim());
      setAddress("");
      setLabel("");
      setNotice(t("miners.added"));
      await invalidate();
    } catch (error) {
      setAddError(apiErrorMessage(error, t, lang));
    } finally {
      setAddPending(false);
    }
  };

  const handleToggle = async (miner: MinerRow) => {
    setBusyAddress(miner.address);
    try {
      await updateMiner(miner.address, { enabled: !miner.enabled });
      setNotice(miner.enabled ? t("miners.disabledNotice") : t("miners.enabledNotice"));
      await invalidate();
    } catch (error) {
      setNotice(apiErrorMessage(error, t, lang));
    } finally {
      setBusyAddress(null);
    }
  };

  const handleRemove = async (miner: MinerRow) => {
    if (!window.confirm(t("miners.removeConfirm", { label: miner.label }))) return;
    setBusyAddress(miner.address);
    try {
      await removeMiner(miner.address);
      setNotice(t("miners.removedNotice"));
      await invalidate();
    } catch (error) {
      setNotice(apiErrorMessage(error, t, lang));
    } finally {
      setBusyAddress(null);
    }
  };

  const openEdit = (miner: MinerRow) => {
    setEditing(miner);
    setEditLabel(miner.label);
  };

  const saveEdit = async () => {
    if (!editing) return;
    setBusyAddress(editing.address);
    try {
      await updateMiner(editing.address, { label: editLabel.trim() });
      setEditing(null);
      setNotice(t("miners.labelUpdated"));
      await invalidate();
    } catch (error) {
      setNotice(apiErrorMessage(error, t, lang));
    } finally {
      setBusyAddress(null);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshPending(true);
    try {
      await refresh();
      setNotice(t("miners.refreshQueued"));
      await invalidate();
    } catch (error) {
      setNotice(apiErrorMessage(error, t, lang));
    } finally {
      setRefreshPending(false);
    }
  };

  const miners = minersQuery.data?.miners ?? [];
  const enabled = miners.filter((miner) => miner.enabled);
  const online = miners.filter((miner) => miner.availability === "online");

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("miners.title")}
        description={t("miners.description")}
        actions={
          <>
            {notice ? <span className="text-xs text-accent">{notice}</span> : null}
            <button
              type="button"
              className="btn px-3 py-1.5 text-xs"
              onClick={handleRefreshAll}
              disabled={refreshPending}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", refreshPending && "animate-spin")} />
              {t("miners.refreshAll")}
            </button>
          </>
        }
      />

      <div className="grid grid-cols-3 gap-3">
        {[
          [t("common.all"), miners.length],
          [t("common.enabled"), enabled.length],
          [t("common.online"), online.length],
        ].map(([label, value]) => (
          <div key={String(label)} className="card flex items-center justify-between px-4 py-3.5">
            <span className="text-xs text-muted">{label}</span>
            <span className="mono text-lg text-fg">{value}</span>
          </div>
        ))}
      </div>

      <SectionCard title={t("miners.addTitle")} subtitle={t("miners.addSubtitle")}>
        <form className="grid gap-3 lg:grid-cols-[1.4fr_0.8fr_auto]" onSubmit={handleAdd}>
          <div>
            <label className="label" htmlFor="miner-address">
              {t("miners.address")}
            </label>
            <input
              id="miner-address"
              className="input mono"
              placeholder={t("miners.addressPlaceholder")}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              disabled={addPending}
              spellCheck={false}
            />
          </div>
          <div>
            <label className="label" htmlFor="miner-label">
              {t("miners.label")}
            </label>
            <input
              id="miner-label"
              className="input"
              placeholder={t("miners.labelPlaceholder")}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              disabled={addPending}
              maxLength={40}
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="btn btn-primary h-[42px] w-full lg:w-auto"
              disabled={addPending || !address.trim()}
            >
              <Plus className="h-4 w-4" />
              {addPending ? t("miners.adding") : t("miners.add")}
            </button>
          </div>
        </form>
        <div className="mt-3">
          <InlineError message={addError} />
        </div>
      </SectionCard>

      {minersQuery.isLoading ? (
        <div className="card space-y-2 p-5">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : (
        <MinerTable
          miners={miners}
          manage={{
            onEdit: openEdit,
            onToggle: handleToggle,
            onRemove: handleRemove,
            busyAddress,
          }}
        />
      )}

      {editing ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setEditing(null)}
          role="dialog"
          aria-modal="true"
          aria-label={t("miners.editLabel")}
        >
          <div
            className="card w-full max-w-md p-5"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-sm font-semibold text-fg">{t("miners.editLabel")}</h2>
            <p className="mono mt-1 break-all text-[11px] text-muted">{editing.address}</p>
            <label className="label mt-4" htmlFor="edit-miner-label">
              {t("miners.label")}
            </label>
            <input
              id="edit-miner-label"
              className="input"
              value={editLabel}
              onChange={(event) => setEditLabel(event.target.value)}
              maxLength={40}
              autoFocus
            />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setEditing(null)}>
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={saveEdit}
                disabled={!editLabel.trim() || busyAddress === editing.address}
              >
                {t("common.save")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
