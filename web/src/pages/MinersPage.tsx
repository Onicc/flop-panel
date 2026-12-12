import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { MinerRow } from "@shared/types";
import { formatCompact, formatFlopCompact, shortAddress } from "@shared/format";
import {
  addMiner,
  getMiners,
  refresh,
  removeMiner,
  updateMiner,
} from "../api/client";
import { apiErrorMessage, formatRelativeI18n, useI18n } from "../i18n";
import {
  EmptyState,
  InlineError,
  PageHeader,
  SectionCard,
  Skeleton,
  StatusBadge,
  cn,
} from "../components/ui";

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
  const [editingAddress, setEditingAddress] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");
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

  const startEdit = (miner: MinerRow) => {
    setEditingAddress(miner.address);
    setEditingLabel(miner.label);
  };

  const saveEdit = async () => {
    if (!editingAddress) return;
    setBusyAddress(editingAddress);
    try {
      await updateMiner(editingAddress, { label: editingLabel.trim() });
      setEditingAddress(null);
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

      <SectionCard
        title={`${t("miners.listTitle")} · ${t("miners.enabledCount", {
          count: enabled.length,
        })}`}
        subtitle={t("miners.listSubtitle")}
        actions={
          <span className="text-xs text-muted">
            {t("miners.counts", {
              total: miners.length,
              disabled: miners.length - enabled.length,
            })}
          </span>
        }
        bodyClassName="p-0"
      >
        {minersQuery.isLoading ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : miners.length === 0 ? (
          <EmptyState title={t("miners.noMiners")} description={t("miners.noMinersDesc")} />
        ) : (
          <div className="divide-y divide-line/40">
            {miners.map((miner) => (
              <div
                key={miner.address}
                className={cn(
                  "flex flex-wrap items-center gap-3 px-5 py-4 transition hover:bg-ink-800/30",
                  !miner.enabled && "opacity-55",
                )}
              >
                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        miner.availability === "online"
                          ? "bg-ok"
                          : miner.availability === "offline"
                            ? "bg-bad"
                            : "bg-muted",
                      )}
                    />
                    {editingAddress === miner.address ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          className="input h-8 w-52 py-1 text-xs"
                          value={editingLabel}
                          onChange={(event) => setEditingLabel(event.target.value)}
                          maxLength={40}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="btn px-2 py-1 text-xs"
                          onClick={saveEdit}
                          disabled={busyAddress === miner.address || !editingLabel.trim()}
                          aria-label={t("common.save")}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost px-2 py-1 text-xs"
                          onClick={() => setEditingAddress(null)}
                          aria-label={t("common.cancel")}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-medium text-fg">{miner.label}</span>
                        {!miner.enabled ? (
                          <span className="badge border-line bg-ink-800 text-muted">
                            {t("miners.disabledBadge")}
                          </span>
                        ) : null}
                      </>
                    )}
                  </div>
                  <div className="mono mt-1 text-[11px] text-muted">{miner.address}</div>
                </div>

                <div className="hidden w-28 sm:block">
                  <StatusBadge availability={miner.availability} />
                </div>
                <div className="hidden w-36 lg:block">
                  <div className="mono text-xs text-fg">
                    {formatCompact(miner.capGn, 2)} Gₙ/s
                  </div>
                  <div className="text-[11px] text-muted">
                    {miner.gpuCount ?? 0} GPU · {formatFlopCompact(miner.totalStakeFlop)} FLOP
                  </div>
                </div>
                <div className="hidden w-32 xl:block">
                  <div className="text-xs text-fg">
                    {formatRelativeI18n(miner.lastGoodAt, lang)}
                  </div>
                  <div className="text-[11px] text-muted">
                    {miner.error ? t("miners.collectorError") : t("miners.collectorOk")}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-ghost px-2 py-1.5 text-xs"
                    onClick={() => startEdit(miner)}
                    title={t("miners.editLabel")}
                    aria-label={t("miners.editLabel")}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost px-2 py-1.5 text-xs"
                    onClick={() => handleToggle(miner)}
                    disabled={busyAddress === miner.address}
                    title={miner.enabled ? t("miners.disable") : t("miners.enable")}
                    aria-label={miner.enabled ? t("miners.disable") : t("miners.enable")}
                  >
                    {miner.enabled ? (
                      <PowerOff className="h-3.5 w-3.5" />
                    ) : (
                      <Power className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost px-2 py-1.5 text-xs text-bad hover:text-bad"
                    onClick={() => handleRemove(miner)}
                    disabled={busyAddress === miner.address}
                    title={t("miners.remove")}
                    aria-label={t("miners.remove")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
