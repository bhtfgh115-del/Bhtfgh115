import React, { useMemo } from 'react';
import {
  DimMode,
  FloorPlan,
  FoundationKind,
  getPlanLevels,
  MepSystem,
  OpeningKind,
  RoofKind,
  SelectionTarget,
  Wall,
} from '../types/plan';
import {
  FLOOR_MATERIALS,
  getCatalogItem,
  OPENING_DEFS,
  PHASE_LABELS,
  WALL_MATERIALS,
} from '../data/catalog';
import {
  computeDimensionGeometry,
  computePlanStats,
  formatArea,
  formatLength,
  uid,
  wallAngle,
  wallLength,
} from '../utils/geometry';
import {
  computeEngineeringTakeoff,
  FOUNDATION_DEFS,
  MEP_SYSTEM_DEFS,
  ROOF_DEFS,
} from '../three/architecturalSystems';
import {
  Copy,
  FlipHorizontal2,
  Lock,
  RotateCw,
  Scissors,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';

interface InspectorPanelProps {
  plan: FloorPlan;
  selection: SelectionTarget;
  onCommitPlan: (updater: (prev: FloorPlan) => FloorPlan) => void;
  onSelect: (target: SelectionTarget) => void;
  onCloseMobile?: () => void;
}

const QUICK_SWATCHES = [
  '#F3F2EE', '#ECE5D6', '#D5C7B2', '#B98C5E', '#6E4F3A',
  '#4B5563', '#232830', '#3F6A52', '#4F6D8A', '#B4433E',
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  plan,
  selection,
  onCommitPlan,
  onSelect,
  onCloseMobile,
}) => {
  const unit = plan.settings.unit;
  const stats = computePlanStats(plan);

  const selectedWall = selection?.type === 'wall' ? plan.walls.find((w) => w.id === selection.id) : null;
  const selectedOpening = selection?.type === 'opening' ? plan.openings.find((o) => o.id === selection.id) : null;
  const selectedFurn = selection?.type === 'furniture' ? plan.furniture.find((f) => f.id === selection.id) : null;
  const selectedRoom = selection?.type === 'room' ? plan.rooms.find((r) => r.id === selection.id) : null;
  const selectedDim = selection?.type === 'dimension' ? plan.dimensions.find((d) => d.id === selection.id) : null;
  const selectedRoof = selection?.type === 'roof' ? (plan.roofs || []).find((r) => r.id === selection.id) : null;
  const selectedFd = selection?.type === 'foundation' ? (plan.foundations || []).find((f) => f.id === selection.id) : null;
  const selectedMep = selection?.type === 'mep' ? (plan.mepRuns || []).find((m) => m.id === selection.id) : null;
  const takeoff = useMemo(() => computeEngineeringTakeoff(plan), [plan]);

  const groupedWallMats = useMemo(() => {
    const map = new Map<string, typeof WALL_MATERIALS>();
    for (const m of WALL_MATERIALS) {
      const list = map.get(m.group) || [];
      list.push(m);
      map.set(m.group, list);
    }
    return Array.from(map.entries());
  }, []);

  const groupedFloorMats = useMemo(() => {
    const map = new Map<string, typeof FLOOR_MATERIALS>();
    for (const m of FLOOR_MATERIALS) {
      const list = map.get(m.group) || [];
      list.push(m);
      map.set(m.group, list);
    }
    return Array.from(map.entries());
  }, []);

  const phaseCounts = useMemo(() => {
    const counts = { structure: 0, finishing: 0, mep: 0, furnishing: 0 };
    for (const f of plan.furniture) {
      const ph = f.phase || getCatalogItem(f.kind)?.phase || 'furnishing';
      if (ph === 'structure') counts.structure += 1;
      else if (ph === 'finishing') counts.finishing += 1;
      else if (ph === 'mep') counts.mep += 1;
      else counts.furnishing += 1;
    }
    return counts;
  }, [plan.furniture]);

  const updateWall = (id: string, patch: Partial<Wall>) => {
    onCommitPlan((prev) => ({
      ...prev,
      walls: prev.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    }));
  };

  const splitWall = (wall: Wall) => {
    const mx = (wall.x1 + wall.x2) / 2;
    const my = (wall.y1 + wall.y2) / 2;
    const wA: Wall = { ...wall, id: uid('w'), x2: mx, y2: my };
    const wB: Wall = { ...wall, id: uid('w'), x1: mx, y1: my };
    onCommitPlan((prev) => ({
      ...prev,
      walls: prev.walls.flatMap((w) => (w.id === wall.id ? [wA, wB] : [w])),
      openings: prev.openings.map((o) => {
        if (o.wallId !== wall.id) return o;
        if (o.t < 0.5) return { ...o, wallId: wA.id, t: Math.min(0.9, o.t * 2) };
        return { ...o, wallId: wB.id, t: Math.max(0.1, (o.t - 0.5) * 2) };
      }),
    }));
    onSelect({ type: 'wall', id: wA.id });
  };

  return (
    <aside className="w-[290px] sm:w-[300px] lg:w-[280px] h-full shrink-0 border-l border-[#E2E6EC] bg-white flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-[#E2E6EC] flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-[#171E29] truncate">
          {selectedFurn
            ? 'Thuộc tính cấu kiện 3D'
            : selectedWall
            ? selectedWall.isFence
              ? 'Tường rào ngoài nhà'
              : 'Thuộc tính tường / vách'
            : selectedOpening
            ? 'Thuộc tính cửa'
            : selectedRoom
            ? 'Thuộc tính khu vực / sàn'
            : selectedDim
            ? 'Đường kích thước Dim'
            : selectedRoof
            ? 'Thuộc tính hệ mái'
            : selectedFd
            ? 'Thuộc tính móng & hố đào'
            : selectedMep
            ? 'Tuyến điện nước (MEP)'
            : 'Thiết lập & Thống kê'}
        </h2>
        <div className="flex items-center gap-2 shrink-0">
          {selection && (
            <button
              type="button"
              onClick={() => onSelect(null)}
              className="text-[11px] text-[#64748B] hover:text-[#171E29]"
            >
              Bỏ chọn
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1 rounded-md text-[#64748B] hover:bg-[#F1F3F6] lg:hidden"
              aria-label="Đóng thuộc tính"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
        {/* FURNITURE / COMPONENT INSPECTOR */}
        {selectedFurn && (() => {
          const catDef = getCatalogItem(selectedFurn.kind);
          const itemPhase = selectedFurn.phase || catDef?.phase || 'furnishing';
          const phaseInfo = PHASE_LABELS.find((p) => p.id === itemPhase);
          const mul = unit === 'cm' ? 100 : 1;
          const uLabel = unit;
          const setField = (key: 'width' | 'depth' | 'height' | 'elevation' | 'rotation', val: number) => {
            onCommitPlan((prev) => ({
              ...prev,
              furniture: prev.furniture.map((f) => (f.id === selectedFurn.id ? { ...f, [key]: val } : f)),
            }));
          };
          return (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={selectedFurn.name}
                    onChange={(e) =>
                      onCommitPlan((prev) => ({
                        ...prev,
                        furniture: prev.furniture.map((f) => (f.id === selectedFurn.id ? { ...f, name: e.target.value } : f)),
                      }))
                    }
                    className="flex-1 text-sm font-semibold text-[#171E29] bg-transparent border-b border-transparent hover:border-[#DCE1E8] focus:border-[#1E5EFF] focus:outline-none py-0.5"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onCommitPlan((prev) => ({
                        ...prev,
                        furniture: prev.furniture.map((f) => (f.id === selectedFurn.id ? { ...f, locked: !f.locked } : f)),
                      }))
                    }
                    title={selectedFurn.locked ? 'Mở khóa' : 'Khóa vị trí'}
                    className="p-1.5 rounded border border-[#E2E6EC] text-[#475569] hover:bg-[#F5F7FA]"
                  >
                    {selectedFurn.locked ? <Lock className="w-3.5 h-3.5 text-[#1E5EFF]" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <div className="text-[11px] text-[#64748B] mt-1 leading-snug">
                  <span className="font-medium text-[#1E5EFF]">{phaseInfo?.label ?? itemPhase}</span>
                  {catDef?.description ? ` · ${catDef.description}` : ''}
                </div>
                {getPlanLevels(plan).length > 1 && (
                  <label className="mt-2 flex items-center justify-between text-[11px] text-[#475569]">
                    <span>Thuộc tầng</span>
                    <select
                      value={selectedFurn.level ?? 0}
                      onChange={(e) => {
                        const lvl = parseInt(e.target.value, 10);
                        onCommitPlan((prev) => ({
                          ...prev,
                          furniture: prev.furniture.map((f) => (f.id === selectedFurn.id ? { ...f, level: lvl } : f)),
                        }));
                      }}
                      className="rounded border border-[#DCE1E8] px-2 py-0.5 text-[11px] text-[#171E29]"
                    >
                      {getPlanLevels(plan).map((lv) => (
                        <option key={lv.index} value={lv.index}>{lv.name}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="space-y-3">
                <DimensionSlider
                  label={`Chiều rộng (${uLabel})`}
                  value={Number((selectedFurn.width * mul).toFixed(unit === 'cm' ? 0 : 2))}
                  min={unit === 'cm' ? 10 : 0.1}
                  max={unit === 'cm' ? 1200 : 12.0}
                  step={unit === 'cm' ? 5 : 0.05}
                  onChange={(v) => setField('width', Math.max(0.1, v / mul))}
                />
                <DimensionSlider
                  label={`Chiều sâu (${uLabel})`}
                  value={Number((selectedFurn.depth * mul).toFixed(unit === 'cm' ? 0 : 2))}
                  min={unit === 'cm' ? 5 : 0.05}
                  max={unit === 'cm' ? 1000 : 10.0}
                  step={unit === 'cm' ? 5 : 0.05}
                  onChange={(v) => setField('depth', Math.max(0.05, v / mul))}
                />
                <DimensionSlider
                  label={`Chiều cao (${uLabel})`}
                  value={Number((selectedFurn.height * mul).toFixed(unit === 'cm' ? 0 : 2))}
                  min={unit === 'cm' ? 2 : 0.02}
                  max={unit === 'cm' ? 600 : 6.0}
                  step={unit === 'cm' ? 5 : 0.05}
                  onChange={(v) => setField('height', Math.max(0.02, v / mul))}
                />
                <DimensionSlider
                  label={`Độ cao đặt (${uLabel})`}
                  value={Number(((selectedFurn.elevation || 0) * mul).toFixed(unit === 'cm' ? 0 : 2))}
                  min={0}
                  max={unit === 'cm' ? 400 : 4.0}
                  step={unit === 'cm' ? 5 : 0.05}
                  onChange={(v) => setField('elevation', Math.max(0, v / mul))}
                />
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#475569]">Góc xoay</span>
                    <button
                      type="button"
                      onClick={() => setField('rotation', (selectedFurn.rotation + 90) % 360)}
                      className="flex items-center gap-1 text-[#1E5EFF] font-medium hover:underline"
                    >
                      <RotateCw className="w-3 h-3" /> +90°
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={355}
                      step={5}
                      value={selectedFurn.rotation}
                      onChange={(e) => setField('rotation', Number(e.target.value))}
                      className="studio-slider flex-1"
                    />
                    <span className="font-mono-num text-[11px] text-[#171E29] w-10 text-right">{selectedFurn.rotation}°</span>
                  </div>
                </div>
              </div>

              {/* Free Color Pickers & Swatches */}
              <div className="pt-3 border-t border-[#E2E6EC] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#334155]">Đổ màu tự do & phối sẵn</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-between gap-2 rounded-md border border-[#E2E6EC] px-2.5 py-1.5 text-[11px] text-[#475569]">
                    <span>Màu chính</span>
                    <input
                      type="color"
                      value={selectedFurn.primaryColor}
                      onChange={(e) =>
                        onCommitPlan((prev) => ({
                          ...prev,
                          furniture: prev.furniture.map((f) => (f.id === selectedFurn.id ? { ...f, primaryColor: e.target.value } : f)),
                        }))
                      }
                      className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 rounded-md border border-[#E2E6EC] px-2.5 py-1.5 text-[11px] text-[#475569]">
                    <span>Màu phụ</span>
                    <input
                      type="color"
                      value={selectedFurn.secondaryColor}
                      onChange={(e) =>
                        onCommitPlan((prev) => ({
                          ...prev,
                          furniture: prev.furniture.map((f) => (f.id === selectedFurn.id ? { ...f, secondaryColor: e.target.value } : f)),
                        }))
                      }
                      className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Quick color dots for primary color */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      title={hex}
                      onClick={() =>
                        onCommitPlan((prev) => ({
                          ...prev,
                          furniture: prev.furniture.map((f) => (f.id === selectedFurn.id ? { ...f, primaryColor: hex } : f)),
                        }))
                      }
                      className={`w-5 h-5 rounded border transition-transform hover:scale-110 ${
                        selectedFurn.primaryColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-[#1E5EFF] ring-1 ring-[#1E5EFF]'
                          : 'border-black/15'
                      }`}
                      style={{ background: hex }}
                    />
                  ))}
                </div>

                {catDef?.colorPresets && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {catDef.colorPresets.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          onCommitPlan((prev) => ({
                            ...prev,
                            furniture: prev.furniture.map((f) =>
                              f.id === selectedFurn.id ? { ...f, primaryColor: preset.primary, secondaryColor: preset.secondary } : f
                            ),
                          }))
                        }
                        className="flex items-center gap-1.5 rounded-md border border-[#E2E6EC] px-2 py-1 text-[10.5px] text-[#334155] hover:bg-[#F5F7FA]"
                      >
                        <span className="w-3 h-3 rounded-full border border-black/15" style={{ background: preset.primary }} />
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#E2E6EC] grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const copy = { ...selectedFurn, id: uid('f'), x: selectedFurn.x + 0.4, y: selectedFurn.y + 0.4 };
                    onCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, copy] }));
                    onSelect({ type: 'furniture', id: copy.id });
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] py-2 text-xs font-medium text-[#171E29] hover:bg-[#F5F7FA]"
                >
                  <Copy className="w-3.5 h-3.5" /> Nhân bản
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCommitPlan((prev) => ({ ...prev, furniture: prev.furniture.filter((f) => f.id !== selectedFurn.id) }));
                    onSelect(null);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Xóa
                </button>
              </div>
            </>
          );
        })()}

        {/* WALL INSPECTOR */}
        {selectedWall && (() => {
          const len = wallLength(selectedWall);
          const ang = wallAngle(selectedWall);
          const activeMat = WALL_MATERIALS.find((m) => m.id === selectedWall.material);
          const setWallLengthExact = (newLen: number) => {
            if (newLen < 0.2) return;
            updateWall(selectedWall.id, {
              x2: Math.round((selectedWall.x1 + Math.cos(ang) * newLen) * 100) / 100,
              y2: Math.round((selectedWall.y1 + Math.sin(ang) * newLen) * 100) / 100,
            });
          };
          return (
            <>
              <div className="space-y-3">
                <DimensionSlider
                  label={`Chiều dài (${unit})`}
                  value={Number((len * (unit === 'cm' ? 100 : 1)).toFixed(unit === 'cm' ? 0 : 2))}
                  min={unit === 'cm' ? 30 : 0.3}
                  max={unit === 'cm' ? 2400 : 24}
                  step={unit === 'cm' ? 5 : 0.05}
                  onChange={(v) => setWallLengthExact(v / (unit === 'cm' ? 100 : 1))}
                />
                <DimensionSlider
                  label="Độ dày tường (cm)"
                  value={Math.round(selectedWall.thickness * 100)}
                  min={6}
                  max={40}
                  step={1}
                  onChange={(v) => updateWall(selectedWall.id, { thickness: v / 100 })}
                />
                <DimensionSlider
                  label="Chiều cao tường (m)"
                  value={Number(selectedWall.height.toFixed(2))}
                  min={0.6}
                  max={5.0}
                  step={0.1}
                  onChange={(v) => updateWall(selectedWall.id, { height: v })}
                />

                <div className="space-y-1.5 pt-1">
                  <label className="flex items-center justify-between text-xs text-[#334155] cursor-pointer">
                    <span>Là vách ngăn nội bộ</span>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedWall.isPartition)}
                      onChange={(e) =>
                        updateWall(selectedWall.id, {
                          isPartition: e.target.checked,
                          isFence: e.target.checked ? false : selectedWall.isFence,
                          thickness: e.target.checked ? 0.1 : 0.18,
                        })
                      }
                      className="accent-[#1E5EFF]"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-[#334155] cursor-pointer">
                    <span>Là tường rào ngoài nhà</span>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedWall.isFence)}
                      onChange={(e) =>
                        updateWall(selectedWall.id, {
                          isFence: e.target.checked,
                          isPartition: e.target.checked ? false : selectedWall.isPartition,
                          height: e.target.checked ? 1.9 : plan.settings.defaultWallHeight,
                          thickness: e.target.checked ? 0.16 : 0.18,
                        })
                      }
                      className="accent-[#1E5EFF]"
                    />
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E6EC] space-y-2.5">
                <div>
                  <div className="text-[11px] font-semibold text-[#334155]">Bề mặt & vật liệu tường</div>
                  {activeMat && (
                    <div className="text-[10.5px] text-[#64748B] mt-0.5 leading-snug">
                      {activeMat.group} · {activeMat.description}
                    </div>
                  )}
                </div>

                {groupedWallMats.map(([grp, mats]) => (
                  <div key={grp} className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">{grp}</div>
                    <div className="grid grid-cols-2 gap-1">
                      {mats.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          title={m.description}
                          onClick={() => updateWall(selectedWall.id, { material: m.id, color: m.color })}
                          className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[10.5px] text-left transition-colors ${
                            selectedWall.material === m.id
                              ? 'border-[#1E5EFF] bg-[#1E5EFF]/5 font-semibold text-[#171E29]'
                              : 'border-[#E2E6EC] text-[#475569] hover:bg-[#F5F7FA]'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-sm border border-black/15 shrink-0" style={{ background: m.color }} />
                          <span className="truncate">{m.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                <label className="flex items-center justify-between rounded-md border border-[#E2E6EC] px-2.5 py-1.5 text-[11px] text-[#475569]">
                  <span>Màu sơn tùy chỉnh</span>
                  <input
                    type="color"
                    value={selectedWall.color}
                    onChange={(e) => updateWall(selectedWall.id, { color: e.target.value })}
                    className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateWall(selectedWall.id, { color: hex })}
                      className="w-5 h-5 rounded border border-black/15 hover:scale-110 transition-transform"
                      style={{ background: hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E6EC] grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => splitWall(selectedWall)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] py-2 text-xs font-medium text-[#171E29] hover:bg-[#F5F7FA]"
                >
                  <Scissors className="w-3.5 h-3.5" /> Chia đôi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCommitPlan((prev) => ({
                      ...prev,
                      walls: prev.walls.filter((w) => w.id !== selectedWall.id),
                      openings: prev.openings.filter((o) => o.wallId !== selectedWall.id),
                    }));
                    onSelect(null);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Xóa
                </button>
              </div>
            </>
          );
        })()}

        {/* OPENING INSPECTOR */}
        {selectedOpening && (
          <>
            <div className="space-y-3">
              <label className="block">
                <span className="text-[11px] text-[#475569]">Loại cửa</span>
                <select
                  value={selectedOpening.kind}
                  onChange={(e) => {
                    const kind = e.target.value as OpeningKind;
                    const def = OPENING_DEFS[kind];
                    onCommitPlan((prev) => ({
                      ...prev,
                      openings: prev.openings.map((o) =>
                        o.id === selectedOpening.id
                          ? { ...o, kind, width: def.width, height: def.height, sillHeight: def.sillHeight }
                          : o
                      ),
                    }));
                  }}
                  className="mt-1 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs focus:border-[#1E5EFF] focus:outline-none"
                >
                  {(Object.keys(OPENING_DEFS) as OpeningKind[]).map((k) => (
                    <option key={k} value={k}>
                      {OPENING_DEFS[k].group} — {OPENING_DEFS[k].name}
                    </option>
                  ))}
                </select>
                <div className="mt-1 text-[10px] text-[#64748B]">
                  {OPENING_DEFS[selectedOpening.kind].materialTag} · {OPENING_DEFS[selectedOpening.kind].description}
                </div>
              </label>

              <DimensionSlider
                label="Chiều rộng cửa (m)"
                value={Number(selectedOpening.width.toFixed(2))}
                min={0.5}
                max={4.0}
                step={0.05}
                onChange={(v) =>
                  onCommitPlan((prev) => ({
                    ...prev,
                    openings: prev.openings.map((o) => (o.id === selectedOpening.id ? { ...o, width: v } : o)),
                  }))
                }
              />
              <DimensionSlider
                label="Chiều cao cửa (m)"
                value={Number(selectedOpening.height.toFixed(2))}
                min={0.4}
                max={2.8}
                step={0.05}
                onChange={(v) =>
                  onCommitPlan((prev) => ({
                    ...prev,
                    openings: prev.openings.map((o) => (o.id === selectedOpening.id ? { ...o, height: v } : o)),
                  }))
                }
              />
              <DimensionSlider
                label="Độ cao bệ cửa (m)"
                value={Number(selectedOpening.sillHeight.toFixed(2))}
                min={0}
                max={2.0}
                step={0.05}
                onChange={(v) =>
                  onCommitPlan((prev) => ({
                    ...prev,
                    openings: prev.openings.map((o) => (o.id === selectedOpening.id ? { ...o, sillHeight: v } : o)),
                  }))
                }
              />
              {!selectedOpening.kind.startsWith('window') && selectedOpening.kind !== 'archway' && (
                <DimensionSlider
                  label="Độ mở cánh (%)"
                  value={Math.round(selectedOpening.openRatio * 100)}
                  min={0}
                  max={100}
                  step={5}
                  onChange={(v) =>
                    onCommitPlan((prev) => ({
                      ...prev,
                      openings: prev.openings.map((o) => (o.id === selectedOpening.id ? { ...o, openRatio: v / 100 } : o)),
                    }))
                  }
                />
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="flex items-center justify-between gap-2 rounded-md border border-[#E2E6EC] px-2.5 py-1.5 text-[11px] text-[#475569]">
                  <span>Màu khung</span>
                  <input
                    type="color"
                    value={selectedOpening.frameColor}
                    onChange={(e) =>
                      onCommitPlan((prev) => ({
                        ...prev,
                        openings: prev.openings.map((o) => (o.id === selectedOpening.id ? { ...o, frameColor: e.target.value } : o)),
                      }))
                    }
                    className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 rounded-md border border-[#E2E6EC] px-2.5 py-1.5 text-[11px] text-[#475569]">
                  <span>Màu cánh</span>
                  <input
                    type="color"
                    value={selectedOpening.leafColor}
                    onChange={(e) =>
                      onCommitPlan((prev) => ({
                        ...prev,
                        openings: prev.openings.map((o) => (o.id === selectedOpening.id ? { ...o, leafColor: e.target.value } : o)),
                      }))
                    }
                    className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onCommitPlan((prev) => ({
                      ...prev,
                      openings: prev.openings.map((o) => (o.id === selectedOpening.id ? { ...o, flipSwing: !o.flipSwing } : o)),
                    }))
                  }
                  className="flex items-center justify-center gap-1 rounded-md border border-[#E2E6EC] py-1.5 text-[11px] font-medium text-[#334155] hover:bg-[#F5F7FA]"
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" /> Đảo chiều mở
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onCommitPlan((prev) => ({
                      ...prev,
                      openings: prev.openings.map((o) => (o.id === selectedOpening.id ? { ...o, flipHinge: !o.flipHinge } : o)),
                    }))
                  }
                  className="flex items-center justify-center gap-1 rounded-md border border-[#E2E6EC] py-1.5 text-[11px] font-medium text-[#334155] hover:bg-[#F5F7FA]"
                >
                  Đổi bản lề
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E2E6EC]">
              <button
                type="button"
                onClick={() => {
                  onCommitPlan((prev) => ({ ...prev, openings: prev.openings.filter((o) => o.id !== selectedOpening.id) }));
                  onSelect(null);
                }}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="w-3.5 h-3.5" /> Xóa cửa này
              </button>
            </div>
          </>
        )}

        {/* ROOM INSPECTOR */}
        {selectedRoom && (() => {
          const activeMat = FLOOR_MATERIALS.find((m) => m.id === selectedRoom.floorMaterial);
          return (
            <>
              <div className="space-y-3">
                <label className="block">
                  <span className="text-[11px] text-[#475569]">Tên khu vực</span>
                  <input
                    type="text"
                    value={selectedRoom.name}
                    onChange={(e) =>
                      onCommitPlan((prev) => ({
                        ...prev,
                        rooms: prev.rooms.map((r) => (r.id === selectedRoom.id ? { ...r, name: e.target.value } : r)),
                      }))
                    }
                    className="mt-1 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs font-semibold focus:border-[#1E5EFF] focus:outline-none"
                  />
                </label>

                <div className="flex items-center justify-between rounded-md bg-[#F5F7FA] px-3 py-2 text-xs">
                  <span className="text-[#475569]">Diện tích sàn</span>
                  <span className="font-mono-num font-semibold text-[#171E29]">
                    {formatArea(selectedRoom.width * selectedRoom.depth)}
                  </span>
                </div>

                <DimensionSlider
                  label="Rộng phòng (m)"
                  value={Number(selectedRoom.width.toFixed(2))}
                  min={0.8}
                  max={24}
                  step={0.1}
                  onChange={(v) =>
                    onCommitPlan((prev) => ({
                      ...prev,
                      rooms: prev.rooms.map((r) => (r.id === selectedRoom.id ? { ...r, width: v } : r)),
                    }))
                  }
                />
                <DimensionSlider
                  label="Dài / sâu (m)"
                  value={Number(selectedRoom.depth.toFixed(2))}
                  min={0.8}
                  max={24}
                  step={0.1}
                  onChange={(v) =>
                    onCommitPlan((prev) => ({
                      ...prev,
                      rooms: prev.rooms.map((r) => (r.id === selectedRoom.id ? { ...r, depth: v } : r)),
                    }))
                  }
                />
              </div>

              <div className="pt-3 border-t border-[#E2E6EC] space-y-2.5">
                <div>
                  <div className="text-[11px] font-semibold text-[#334155]">Vật liệu lát sàn & sân vườn</div>
                  {activeMat && (
                    <div className="text-[10.5px] text-[#64748B] mt-0.5 leading-snug">
                      {activeMat.group} · {activeMat.description}
                    </div>
                  )}
                </div>

                {groupedFloorMats.map(([grp, mats]) => (
                  <div key={grp} className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">{grp}</div>
                    <div className="grid grid-cols-2 gap-1">
                      {mats.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          title={m.description}
                          onClick={() =>
                            onCommitPlan((prev) => ({
                              ...prev,
                              rooms: prev.rooms.map((r) =>
                                r.id === selectedRoom.id ? { ...r, floorMaterial: m.id, floorColor: m.color } : r
                              ),
                            }))
                          }
                          className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[10.5px] text-left transition-colors ${
                            selectedRoom.floorMaterial === m.id
                              ? 'border-[#1E5EFF] bg-[#1E5EFF]/5 font-semibold text-[#171E29]'
                              : 'border-[#E2E6EC] text-[#475569] hover:bg-[#F5F7FA]'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-sm border border-black/15 shrink-0" style={{ background: m.color }} />
                          <span className="truncate">{m.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                <label className="flex items-center justify-between rounded-md border border-[#E2E6EC] px-2.5 py-1.5 text-[11px] text-[#475569]">
                  <span>Màu sàn tùy chỉnh</span>
                  <input
                    type="color"
                    value={selectedRoom.floorColor}
                    onChange={(e) =>
                      onCommitPlan((prev) => ({
                        ...prev,
                        rooms: prev.rooms.map((r) => (r.id === selectedRoom.id ? { ...r, floorColor: e.target.value } : r)),
                      }))
                    }
                    className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => {
                  onCommitPlan((prev) => ({ ...prev, rooms: prev.rooms.filter((r) => r.id !== selectedRoom.id) }));
                  onSelect(null);
                }}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="w-3.5 h-3.5" /> Xóa mảng phòng
              </button>
            </>
          );
        })()}

        {/* DIMENSION LINE INSPECTOR */}
        {selectedDim && (() => {
          const dGeom = computeDimensionGeometry(selectedDim, plan);
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-md bg-[#F5F7FA] px-3 py-2 text-xs">
                <span className="text-[#475569]">Độ dài thực ({dGeom.tag || 'Tim'})</span>
                <span className="font-mono-num font-semibold text-[#0F766E]">
                  {formatLength(dGeom.length, unit)}
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-[#475569]">Kiểu đo kích thước</span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#F1F3F6] p-1">
                  {(
                    [
                      { id: 'center', label: 'Tim tường' },
                      { id: 'clear', label: 'Lọt lòng' },
                      { id: 'outer', label: 'Phủ bì' },
                    ] as Array<{ id: DimMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onCommitPlan((prev) => ({
                          ...prev,
                          dimensions: prev.dimensions.map((d) =>
                            d.id === selectedDim.id ? { ...d, dimMode: m.id } : d
                          ),
                        }))
                      }
                      className={`py-1 rounded text-[10.5px] font-medium ${
                        (selectedDim.dimMode || 'center') === m.id
                          ? 'bg-white text-[#171E29] shadow-sm'
                          : 'text-[#556274]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="text-[11px] text-[#475569]">Ghi chú tùy chỉnh (tùy chọn)</span>
                <input
                  type="text"
                  placeholder="Để trống để hiện số tự động"
                  value={selectedDim.label || ''}
                  onChange={(e) =>
                    onCommitPlan((prev) => ({
                      ...prev,
                      dimensions: prev.dimensions.map((d) =>
                        d.id === selectedDim.id ? { ...d, label: e.target.value || undefined } : d
                      ),
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs focus:border-[#1E5EFF] focus:outline-none"
                />
              </label>
              <DimensionSlider
                label="Khoảng đẩy đường Dim (m)"
                value={Number(selectedDim.offset.toFixed(2))}
                min={-2.5}
                max={2.5}
                step={0.1}
                onChange={(v) =>
                  onCommitPlan((prev) => ({
                    ...prev,
                    dimensions: prev.dimensions.map((d) => (d.id === selectedDim.id ? { ...d, offset: v } : d)),
                  }))
                }
              />
              <button
                type="button"
                onClick={() => {
                  onCommitPlan((prev) => ({ ...prev, dimensions: prev.dimensions.filter((d) => d.id !== selectedDim.id) }));
                  onSelect(null);
                }}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="w-3.5 h-3.5" /> Xóa đường Dim
              </button>
            </div>
          );
        })()}

        {/* ROOF INSPECTOR */}
        {selectedRoof && (
          <div className="space-y-3">
            <label className="block">
              <span className="text-[11px] text-[#475569]">Loại mái</span>
              <select
                value={selectedRoof.kind}
                onChange={(e) => {
                  const k = e.target.value as RoofKind;
                  const def = ROOF_DEFS[k];
                  onCommitPlan((prev) => ({
                    ...prev,
                    roofs: (prev.roofs || []).map((r) =>
                      r.id === selectedRoof.id
                        ? { ...r, kind: k, name: def.name, slopeDeg: def.defaultSlopeDeg, primaryColor: def.primaryColor, secondaryColor: def.secondaryColor, parapetHeight: def.defaultParapet }
                        : r
                    ),
                  }));
                }}
                className="mt-1 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs bg-white"
              >
                {(Object.entries(ROOF_DEFS) as Array<[RoofKind, (typeof ROOF_DEFS)[RoofKind]]>).map(([id, def]) => (
                  <option key={id} value={id}>{def.name}</option>
                ))}
              </select>
            </label>
            <DimensionSlider label="Chiều rộng (m)" value={selectedRoof.width} min={2} max={24} step={0.2} onChange={(v) => onCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).map((r) => (r.id === selectedRoof.id ? { ...r, width: v } : r)) }))} />
            <DimensionSlider label="Chiều sâu (m)" value={selectedRoof.depth} min={2} max={24} step={0.2} onChange={(v) => onCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).map((r) => (r.id === selectedRoof.id ? { ...r, depth: v } : r)) }))} />
            <DimensionSlider label="Cao độ đặt mái (m)" value={selectedRoof.elevation} min={2} max={20} step={0.1} onChange={(v) => onCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).map((r) => (r.id === selectedRoof.id ? { ...r, elevation: v } : r)) }))} />
            {selectedRoof.kind === 'flat_concrete' ? (
              <DimensionSlider label="Cao gờ chắn mái Parapet (m)" value={selectedRoof.parapetHeight} min={0.1} max={1.4} step={0.05} onChange={(v) => onCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).map((r) => (r.id === selectedRoof.id ? { ...r, parapetHeight: v } : r)) }))} />
            ) : (
              <>
                <DimensionSlider label="Độ dốc mái (°)" value={selectedRoof.slopeDeg} min={5} max={48} step={1} onChange={(v) => onCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).map((r) => (r.id === selectedRoof.id ? { ...r, slopeDeg: v } : r)) }))} />
                <DimensionSlider label="Độ vươn diềm mái (m)" value={selectedRoof.overhang} min={0} max={1.8} step={0.05} onChange={(v) => onCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).map((r) => (r.id === selectedRoof.id ? { ...r, overhang: v } : r)) }))} />
              </>
            )}
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#475569]">Màu mái chính</span>
              <input type="color" value={selectedRoof.primaryColor} onChange={(e) => onCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).map((r) => (r.id === selectedRoof.id ? { ...r, primaryColor: e.target.value } : r)) }))} className="w-8 h-6 rounded border cursor-pointer" />
            </div>
            <button
              type="button"
              onClick={() => {
                onCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).filter((r) => r.id !== selectedRoof.id) }));
                onSelect(null);
              }}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="w-3.5 h-3.5" /> Xóa hệ mái
            </button>
          </div>
        )}

        {/* FOUNDATION INSPECTOR */}
        {selectedFd && (
          <div className="space-y-3">
            <label className="block">
              <span className="text-[11px] text-[#475569]">Loại móng</span>
              <select
                value={selectedFd.kind}
                onChange={(e) => {
                  const k = e.target.value as FoundationKind;
                  onCommitPlan((p) => ({ ...p, foundations: (p.foundations || []).map((f) => (f.id === selectedFd.id ? { ...f, kind: k, name: FOUNDATION_DEFS[k].name } : f)) }));
                }}
                className="mt-1 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs bg-white"
              >
                {(Object.entries(FOUNDATION_DEFS) as Array<[FoundationKind, (typeof FOUNDATION_DEFS)[FoundationKind]]>).map(([id, def]) => (
                  <option key={id} value={id}>{def.name}</option>
                ))}
              </select>
            </label>
            <DimensionSlider label="Độ sâu hố đào đất (m)" value={selectedFd.excavationDepth} min={0.4} max={4.0} step={0.1} onChange={(v) => onCommitPlan((p) => ({ ...p, foundations: (p.foundations || []).map((f) => (f.id === selectedFd.id ? { ...f, excavationDepth: v } : f)) }))} />
            <DimensionSlider label="Bề rộng móng (m)" value={selectedFd.width} min={0.2} max={12} step={0.1} onChange={(v) => onCommitPlan((p) => ({ ...p, foundations: (p.foundations || []).map((f) => (f.id === selectedFd.id ? { ...f, width: v } : f)) }))} />
            <DimensionSlider label="Chiều dày bê tông (m)" value={selectedFd.height} min={0.15} max={1.2} step={0.05} onChange={(v) => onCommitPlan((p) => ({ ...p, foundations: (p.foundations || []).map((f) => (f.id === selectedFd.id ? { ...f, height: v } : f)) }))} />
            <button
              type="button"
              onClick={() => {
                onCommitPlan((p) => ({ ...p, foundations: (p.foundations || []).filter((f) => f.id !== selectedFd.id) }));
                onSelect(null);
              }}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="w-3.5 h-3.5" /> Xóa cấu kiện móng
            </button>
          </div>
        )}

        {/* MEP RUN INSPECTOR */}
        {selectedMep && (
          <div className="space-y-3">
            <label className="block">
              <span className="text-[11px] text-[#475569]">Hệ thống MEP</span>
              <select
                value={selectedMep.system}
                onChange={(e) => {
                  const s = e.target.value as MepSystem;
                  onCommitPlan((p) => ({ ...p, mepRuns: (p.mepRuns || []).map((m) => (m.id === selectedMep.id ? { ...m, system: s, name: MEP_SYSTEM_DEFS[s].name } : m)) }));
                }}
                className="mt-1 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs bg-white"
              >
                {(Object.entries(MEP_SYSTEM_DEFS) as Array<[MepSystem, (typeof MEP_SYSTEM_DEFS)[MepSystem]]>).map(([id, def]) => (
                  <option key={id} value={id}>{def.name}</option>
                ))}
              </select>
            </label>
            <DimensionSlider label="Đường kính ống/dây (mm)" value={selectedMep.diameterMm} min={16} max={160} step={2} onChange={(v) => onCommitPlan((p) => ({ ...p, mepRuns: (p.mepRuns || []).map((m) => (m.id === selectedMep.id ? { ...m, diameterMm: v } : m)) }))} />
            <button
              type="button"
              onClick={() => {
                onCommitPlan((p) => ({ ...p, mepRuns: (p.mepRuns || []).filter((m) => m.id !== selectedMep.id) }));
                onSelect(null);
              }}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="w-3.5 h-3.5" /> Xóa tuyến MEP
            </button>
          </div>
        )}

        {/* DEFAULT PROJECT SETTINGS & RENOVATION SUMMARY */}
        {!selection && (
          <>
            <section className="space-y-2.5">
              <div className="text-[11px] font-semibold text-[#334155]">Tổng quan & Dự toán nhanh</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-[#E2E6EC] bg-[#FAFBFC] p-2.5">
                  <div className="text-[10.5px] text-[#64748B]">Tổng sàn</div>
                  <div className="font-mono-num text-sm font-bold text-[#171E29] mt-0.5">
                    {formatArea(stats.totalFloorArea)}
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E6EC] bg-[#FAFBFC] p-2.5">
                  <div className="text-[10.5px] text-[#64748B]">Sơn tường ròng</div>
                  <div className="font-mono-num text-sm font-bold text-[#171E29] mt-0.5">
                    {formatArea(stats.netWallArea)}
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-[#64748B] px-0.5 space-y-1">
                <div className="flex justify-between">
                  <span>Phòng / cửa</span>
                  <span className="font-mono-num text-[#171E29]">{stats.roomCount} · {stats.doorCount} đi · {stats.windowCount} sổ</span>
                </div>
                <div className="flex justify-between">
                  <span>Diện tích mái</span>
                  <span className="font-mono-num text-[#171E29]">{takeoff.roofAreaM2.toFixed(1)} m²</span>
                </div>
                <div className="flex justify-between">
                  <span>Đào đất / BT móng</span>
                  <span className="font-mono-num text-[#171E29]">{takeoff.excavationM3.toFixed(1)} / {takeoff.concreteM3.toFixed(1)} m³</span>
                </div>
                {Object.entries(takeoff.mepBySystem).map(([sys, val]) => {
                  const def = MEP_SYSTEM_DEFS[sys as MepSystem];
                  if (!def) return null;
                  return (
                    <div key={sys} className="flex justify-between items-center">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: def.color }} />
                        {def.short}
                      </span>
                      <span className="font-mono-num text-[#171E29]">
                        {val.meters.toFixed(1)} m ({val.elbows} co)
                      </span>
                    </div>
                  );
                })}
                <div className="flex justify-between pt-1 border-t border-[#EEF1F5]">
                  <span>Kết cấu / Hoàn thiện</span>
                  <span className="font-mono-num text-[#171E29]">{phaseCounts.structure} / {phaseCounts.finishing} món</span>
                </div>
                <div className="flex justify-between">
                  <span>Thiết bị / Nội thất</span>
                  <span className="font-mono-num text-[#171E29]">{phaseCounts.mep} / {phaseCounts.furnishing} món</span>
                </div>
              </div>
            </section>

            <section className="pt-3 border-t border-[#E2E6EC] space-y-2.5">
              <div className="text-[11px] font-semibold text-[#334155]">Hiển thị, Móng, Mái & MEP</div>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F1F3F6] p-1">
                <button
                  type="button"
                  onClick={() => onCommitPlan((p) => ({ ...p, settings: { ...p.settings, unit: 'm' } }))}
                  className={`py-1 rounded-md text-xs font-medium transition-colors ${
                    unit === 'm' ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#556274]'
                  }`}
                >
                  Đơn vị mét (m)
                </button>
                <button
                  type="button"
                  onClick={() => onCommitPlan((p) => ({ ...p, settings: { ...p.settings, unit: 'cm' } }))}
                  className={`py-1 rounded-md text-xs font-medium transition-colors ${
                    unit === 'cm' ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#556274]'
                  }`}
                >
                  Centimét (cm)
                </button>
              </div>

              {(
                [
                  { key: 'showGrid', label: 'Hiện lưới tọa độ', def: true },
                  { key: 'showAutoDims', label: 'Tự động hiện Dim tường', def: true },
                  { key: 'showRoomLabels', label: 'Hiện tên phòng & m²', def: true },
                  { key: 'showHiddenLines', label: 'Hiện nét ẩn / nét đứt kết cấu', def: true },
                  { key: 'showRoofs', label: 'Hiện lớp mái 3D/2D', def: true },
                  { key: 'showExcavation', label: 'Hiện hố đào & móng âm nền', def: false },
                  { key: 'showMep', label: 'Hiện mạng lưới dây/ống MEP', def: true },
                  { key: 'snapToGrid', label: 'Bắt dính lưới', def: true },
                  { key: 'snapToWalls', label: 'Bắt giao điểm & sát mí tường', def: true },
                ] as const
              ).map((item) => (
                <label key={item.key} className="flex items-center justify-between text-xs text-[#334155] cursor-pointer">
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={plan.settings[item.key] ?? item.def}
                    onChange={(e) =>
                      onCommitPlan((p) => ({
                        ...p,
                        settings: { ...p.settings, [item.key]: e.target.checked },
                      }))
                    }
                    className="accent-[#1E5EFF]"
                  />
                </label>
              ))}

              <DimensionSlider
                label="Cao tường mặc định (m)"
                value={plan.settings.defaultWallHeight}
                min={2.2}
                max={4.5}
                step={0.1}
                onChange={(v) => onCommitPlan((p) => ({ ...p, settings: { ...p.settings, defaultWallHeight: v } }))}
              />
            </section>

            {/* Quick Room Area Table */}
            {plan.rooms.length > 0 && (
              <section className="pt-3 border-t border-[#E2E6EC]">
                <div className="text-[11px] font-semibold text-[#334155] mb-2">Danh sách khu vực</div>
                <div className="divide-y divide-[#EEF1F5]">
                  {plan.rooms.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelect({ type: 'room', id: r.id })}
                      className="w-full flex items-center justify-between py-1.5 text-xs hover:text-[#1E5EFF] transition-colors"
                    >
                      <span className="truncate pr-2 text-[#334155]">{r.name}</span>
                      <span className="font-mono-num text-[#64748B] shrink-0">{formatArea(r.width * r.depth)}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  );
};

const DimensionSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, onChange }) => (
  <div>
    <div className="flex items-center justify-between text-[11px] mb-1">
      <span className="text-[#475569]">{label}</span>
      <input
        type="number"
        value={value}
        step={step}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        className="font-mono-num w-16 rounded border border-[#DCE1E8] px-1.5 py-0.5 text-right text-[11px] text-[#171E29] focus:border-[#1E5EFF] focus:outline-none"
      />
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={Math.min(max, Math.max(min, value))}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="studio-slider w-full"
    />
  </div>
);
