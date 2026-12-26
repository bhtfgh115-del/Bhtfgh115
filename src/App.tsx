import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConstructionPhase,
  CustomModelAsset,
  DimMode,
  EnvironmentOptions,
  FloorLevel,
  FloorMaterialId,
  FloorPlan,
  FoundationKind,
  FurnitureItem,
  FurnitureKind,
  getPlanLevels,
  GizmoMode,
  LightingPreset,
  MepHostSurface,
  MepSystem,
  OpeningKind,
  RenderStyle,
  RoofKind,
  RoomZone,
  SelectionTarget,
  ToolMode,
  ViewMode,
  Wall,
  WallCutMode,
  WallMaterialId,
} from './types/plan';
import { FLOOR_MATERIALS, getCatalogItem, PHASE_LABELS, WALL_MATERIALS } from './data/catalog';
import { clonePlan, PLAN_TEMPLATES } from './data/templates';
import { computePlanBounds, splitWallAtPoint, uid, wallLength } from './utils/geometry';
import { detectPlanClashes } from './utils/clashDetection';
import { BuiltinGlbDef, deleteCustomModel, listCustomModels, saveCustomModel } from './three/customModels';
import {
  autoRouteMepPath,
  FOUNDATION_DEFS,
  generateAutoFoundations,
  generateAutoRoof,
  MEP_HOST_DEFS,
  MEP_QUICK_DEVICES,
  MEP_SYSTEM_DEFS,
  ROOF_DEFS,
} from './three/architecturalSystems';
import { Canvas2D } from './components/Canvas2D';
import { Viewport3D } from './components/Viewport3D';
import { CatalogPanel, RoomShapePreset } from './components/CatalogPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { SvgLayerStudio } from './components/SvgLayerStudio';
import { ProjectsModal } from './components/ProjectsModal';
import {
  AlertTriangle,
  Box,
  Cable,
  ChevronDown,
  ChevronUp,
  Columns2,
  Columns3,
  Copy,
  DoorOpen,
  Eraser,
  Fence,
  FolderOpen,
  Footprints,
  Grid2x2,
  Home,
  Layers,
  Link2,
  Magnet,
  Minus,
  MousePointer2,
  PaintBucket,
  PanelLeftOpen,
  PanelRightOpen,
  PenLine,
  Plus,
  Redo2,
  Ruler,
  Save,
  Scissors,
  Shovel,
  SlidersHorizontal,
  Square,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';

const STORAGE_KEY = 'homeplan3d_projects_v1';

function loadInitialProjects(): FloorPlan[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FloorPlan[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [PLAN_TEMPLATES[0].create()];
}

export default function App() {
  const [initialProjects] = useState<FloorPlan[]>(loadInitialProjects);
  const [projects, setProjects] = useState<FloorPlan[]>(initialProjects);
  const [activeId, setActiveId] = useState<string>(initialProjects[0].id);
  const [plan, setPlan] = useState<FloorPlan>(initialProjects[0]);
  const [historyPast, setHistoryPast] = useState<FloorPlan[]>([]);
  const [historyFuture, setHistoryFuture] = useState<FloorPlan[]>([]);

  const [viewMode, setViewMode] = useState<ViewMode>('2d');
  const [tool, setTool] = useState<ToolMode>('select');
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [paintConfig, setPaintConfig] = useState<{ wallMat: WallMaterialId; floorMat: FloorMaterialId; color: string }>({
    wallMat: 'plaster_cream',
    floorMat: 'oak_wood',
    color: '#ECE5D6',
  });
  const [phase, setPhase] = useState<ConstructionPhase>('all');
  const [activeLevel, setActiveLevel] = useState<number>(0);
  const [showAllLevels, setShowAllLevels] = useState<boolean>(true);
  const [renderStyle, setRenderStyle] = useState<RenderStyle>('realistic');
  const [customModels, setCustomModels] = useState<CustomModelAsset[]>([]);
  const [clashOpen, setClashOpen] = useState<boolean>(false);
  const [activeOpeningKind, setActiveOpeningKind] = useState<OpeningKind>('door_single');
  const [dimMode, setDimMode] = useState<DimMode>(initialProjects[0].settings.autoDimMode || 'outer');
  const [activeMepSystem, setActiveMepSystem] = useState<MepSystem>('water_cold');
  const [activeMepHost, setActiveMepHost] = useState<MepHostSurface>('wall');
  const [activeMepElevation, setActiveMepElevation] = useState<number>(0.55);
  const [mepConnectFromId, setMepConnectFromId] = useState<string | null>(null);
  const [roomSelectMode, setRoomSelectMode] = useState<'both' | 'floor'>('both');
  const [activeRoofKind, setActiveRoofKind] = useState<RoofKind>('tile_hip');
  const [activeFoundationKind, setActiveFoundationKind] = useState<FoundationKind>('isolated_pad');
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [lighting, setLighting] = useState<LightingPreset>('day');
  const [wallCut, setWallCut] = useState<WallCutMode>('full');
  const [envOptions, setEnvOptions] = useState<EnvironmentOptions>({
    showSurroundings: true,
    showHouses: true,
    showRiverAndMountains: true,
    showTraffic: true,
  });

  // Auto-collapse side drawers on mobile phones so viewport is unobstructed
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1200 : true
  );
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [saveToast, setSaveToast] = useState(false);

  // Load saved GLB/GLTF models from IndexedDB on mount
  useEffect(() => {
    listCustomModels().then(setCustomModels);
  }, []);

  const levels = useMemo(() => getPlanLevels(plan), [plan]);
  const clashes = useMemo(() => detectPlanClashes(plan), [plan]);
  const clashIds = useMemo(() => {
    const s = new Set<string>();
    for (const c of clashes) {
      for (const id of c.relatedIds) s.add(id);
    }
    return s;
  }, [clashes]);

  const persistPlan = useCallback((next: FloorPlan) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === next.id);
      const updated = exists ? prev.map((p) => (p.id === next.id ? next : p)) : [next, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // quota exceeded
      }
      return updated;
    });
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => persistPlan(plan), 600);
    return () => window.clearTimeout(t);
  }, [plan, persistPlan]);

  const planRef = useRef<FloorPlan>(plan);
  planRef.current = plan;

  const handlePreviewPlan = useCallback((updater: (prev: FloorPlan) => FloorPlan) => {
    setPlan((prev) => {
      const next = updater(prev);
      planRef.current = next;
      return next;
    });
  }, []);

  const handleCommitPlan = useCallback((updater: (prev: FloorPlan) => FloorPlan) => {
    const prev = planRef.current;
    const next = { ...updater(prev), updatedAt: Date.now() };
    setHistoryPast((past) => [...past.slice(-34), clonePlan(prev)]);
    setHistoryFuture([]);
    planRef.current = next;
    setPlan(next);
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      const current = planRef.current;
      planRef.current = previous;
      queueMicrotask(() => {
        setHistoryFuture((future) => [clonePlan(current), ...future.slice(0, 34)]);
        setPlan(previous);
        setSelection(null);
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      const current = planRef.current;
      planRef.current = next;
      queueMicrotask(() => {
        setHistoryPast((past) => [...past.slice(-34), clonePlan(current)]);
        setPlan(next);
        setSelection(null);
      });
      return future.slice(1);
    });
  }, []);

  const handleAddFurnitureAt = useCallback(
    (kind: FurnitureKind, x: number, y: number) => {
      const def = getCatalogItem(kind);
      if (!def) return;
      const item: FurnitureItem = {
        id: uid('f'),
        kind: def.kind,
        name: def.name,
        x,
        y,
        elevation: def.elevation,
        width: def.width,
        depth: def.depth,
        height: def.height,
        rotation: 0,
        primaryColor: def.primaryColor,
        secondaryColor: def.secondaryColor,
        phase: def.phase,
        level: activeLevel,
      };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setTool('select');
    },
    [handleCommitPlan, activeLevel]
  );

  const handleAddCustomModel = useCallback(
    (asset: CustomModelAsset) => {
      const b = computePlanBounds(planRef.current);
      const item: FurnitureItem = {
        id: uid('f'),
        kind: 'custom_glb',
        name: asset.name,
        modelAssetId: asset.id,
        x: b.cx,
        y: b.cy,
        elevation: 0,
        width: 1.2,
        depth: 1.0,
        height: 1.2,
        rotation: 0,
        primaryColor: '#64748B',
        secondaryColor: '#94A3B8',
        phase: 'furnishing',
        level: activeLevel,
      };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setViewMode('3d');
    },
    [handleCommitPlan, activeLevel]
  );

  const handleImportGlbFile = useCallback(
    async (file: File) => {
      const asset = await saveCustomModel(file.name, file, 'file');
      setCustomModels((prev) => [asset, ...prev]);
      handleAddCustomModel(asset);
    },
    [handleAddCustomModel]
  );

  const handleImportGlbUrl = useCallback(
    async (url: string, name: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}: không thể tải tệp .glb từ URL này.`);
      const blob = await res.blob();
      const asset = await saveCustomModel(name, blob, 'url');
      setCustomModels((prev) => [asset, ...prev]);
      handleAddCustomModel(asset);
    },
    [handleAddCustomModel]
  );

  const handleAddBuiltinGlb = useCallback(
    (def: BuiltinGlbDef) => {
      const b = computePlanBounds(planRef.current);
      const jitter = (planRef.current.furniture.length % 5) * 0.25 - 0.5;
      const item: FurnitureItem = {
        id: uid('f'),
        kind: 'custom_glb',
        name: def.name,
        modelUrl: def.url,
        x: Math.round((b.cx + jitter) * 20) / 20,
        y: Math.round((b.cy + jitter) * 20) / 20,
        elevation: def.elevation,
        width: def.width,
        depth: def.depth,
        height: def.height,
        rotation: 0,
        primaryColor: '#FFFFFF',
        secondaryColor: '#94A3B8',
        phase: def.phase,
        level: activeLevel,
      };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setViewMode('3d');
      setTool('select');
    },
    [handleCommitPlan, activeLevel]
  );

  const handleDeleteCustomModel = useCallback(async (id: string) => {
    await deleteCustomModel(id);
    setCustomModels((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const handleAddLevel = useCallback(() => {
    const current = getPlanLevels(planRef.current);
    const upperLevels = current.filter((l) => l.index >= 0);
    const nextIdx = upperLevels.length > 0 ? Math.max(...upperLevels.map((l) => l.index)) + 1 : 0;
    const last = upperLevels[upperLevels.length - 1];
    const nextElev = last ? last.elevation + last.height : 0;
    const newLevel: FloorLevel = {
      index: nextIdx,
      name: `Tầng ${nextIdx + 1}`,
      elevation: Math.round(nextElev * 100) / 100,
      height: planRef.current.settings.defaultWallHeight || 3.0,
    };
    handleCommitPlan((prev) => ({ ...prev, levels: [...getPlanLevels(prev), newLevel] }));
    setActiveLevel(nextIdx);
  }, [handleCommitPlan]);

  const handleDeleteLevel = useCallback(
    (levelIdx: number) => {
      if (levelIdx <= 0) return; // Keep Móng (-1) & Tầng 1 (0) protected
      handleCommitPlan((prev) => {
        const remainingLevels = getPlanLevels(prev)
          .filter((l) => l.index !== levelIdx)
          .map((l) => (l.index > levelIdx ? { ...l, index: l.index - 1, name: `Tầng ${l.index}` } : l));
        // Recompute elevation stack cleanly from level 0 upwards
        let elev = 0;
        const normalized = remainingLevels.map((l) => {
          if (l.index < 0) return { ...l, elevation: -1.5 };
          const out = { ...l, elevation: Math.round(elev * 100) / 100 };
          elev += l.height;
          return out;
        });
        const removedWallIds = new Set(prev.walls.filter((w) => (w.level ?? 0) === levelIdx).map((w) => w.id));
        const shiftLvl = (lv?: number) => {
          const cur = lv ?? 0;
          return cur > levelIdx ? cur - 1 : cur;
        };
        return {
          ...prev,
          levels: normalized,
          walls: prev.walls.filter((w) => (w.level ?? 0) !== levelIdx).map((w) => ({ ...w, level: shiftLvl(w.level) })),
          rooms: prev.rooms.filter((r) => (r.level ?? 0) !== levelIdx).map((r) => ({ ...r, level: shiftLvl(r.level) })),
          furniture: prev.furniture.filter((f) => (f.level ?? 0) !== levelIdx).map((f) => ({ ...f, level: shiftLvl(f.level) })),
          dimensions: prev.dimensions.filter((d) => (d.level ?? 0) !== levelIdx).map((d) => ({ ...d, level: shiftLvl(d.level) })),
          openings: prev.openings.filter((o) => !removedWallIds.has(o.wallId)),
          mepRuns: (prev.mepRuns || []).filter((m) => (m.level ?? 0) !== levelIdx).map((m) => ({ ...m, level: shiftLvl(m.level) })),
        };
      });
      setSelection(null);
      setActiveLevel((cur) => (cur >= levelIdx ? Math.max(0, cur - 1) : cur));
    },
    [handleCommitPlan]
  );

  const handleUpdateLevelHeight = useCallback(
    (levelIdx: number, nextHeight: number) => {
      if (levelIdx < 0) return;
      const clamped = Math.max(2.2, Math.min(6.0, Math.round(nextHeight * 20) / 20));
      handleCommitPlan((prev) => {
        const curLevels = getPlanLevels(prev).map((lv) => ({ ...lv }));
        let elev = 0;
        const updated = curLevels.map((lv) => {
          if (lv.index < 0) return { ...lv, elevation: -1.5 };
          const h = lv.index === levelIdx ? clamped : lv.height;
          const out = { ...lv, elevation: Math.round(elev * 100) / 100, height: h };
          elev += h;
          return out;
        });
        return { ...prev, levels: updated };
      });
    },
    [handleCommitPlan]
  );

  const handleSelectMepHost = useCallback(
    (host: MepHostSurface, sysOverride?: MepSystem) => {
      const sys = sysOverride ?? activeMepSystem;
      const lvH = levels.find((l) => l.index === activeLevel)?.height ?? planRef.current.settings.defaultWallHeight ?? 3.0;
      setActiveMepHost(host);
      setActiveMepElevation(MEP_HOST_DEFS[host].defaultElev(lvH, sys));
    },
    [activeMepSystem, levels, activeLevel]
  );

  const handleMepDeviceAutoConnect = useCallback(
    (targetId: string) => {
      if (!mepConnectFromId || mepConnectFromId === targetId) return;
      const from = planRef.current.furniture.find((f) => f.id === mepConnectFromId);
      const to = planRef.current.furniture.find((f) => f.id === targetId);
      if (!from || !to) return;
      const lvH = levels.find((l) => l.index === (from.level ?? 0))?.height ?? 3.0;
      const run = autoRouteMepPath(from, to, activeMepSystem, activeMepHost, lvH);
      handleCommitPlan((prev) => ({
        ...prev,
        mepRuns: [...(prev.mepRuns || []), run],
        settings: { ...prev.settings, showMep: true },
      }));
      setSelection({ type: 'mep', id: run.id });
      setMepConnectFromId(null);
      setPhase('mep');
    },
    [mepConnectFromId, activeMepSystem, activeMepHost, levels, handleCommitPlan]
  );

  const handleQuickMepPlace = useCallback(
    (kind: FurnitureKind, sys: MepSystem, host: MepHostSurface) => {
      setActiveMepSystem(sys);
      handleSelectMepHost(host, sys);
      const b = computePlanBounds(planRef.current);
      const jitter = (planRef.current.furniture.length % 4) * 0.45 - 0.6;
      const def = getCatalogItem(kind);
      if (!def) return;
      const item: FurnitureItem = {
        id: uid('f'),
        kind: def.kind,
        name: def.name,
        x: Math.round((b.cx + jitter) * 20) / 20,
        y: Math.round((b.cy + jitter) * 20) / 20,
        elevation: def.elevation,
        width: def.width,
        depth: def.depth,
        height: def.height,
        rotation: 0,
        primaryColor: def.primaryColor,
        secondaryColor: def.secondaryColor,
        phase: 'mep',
        level: Math.max(0, activeLevel),
      };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setPhase('mep');
      setTool('select');
    },
    [activeLevel, handleCommitPlan, handleSelectMepHost]
  );

  const handleAddRoomPreset = useCallback(
    (preset: RoomShapePreset) => {
      const b = computePlanBounds(planRef.current);
      const ox = Math.round((b.maxX + 0.6) * 2) / 2;
      const oy = Math.round(b.minY * 2) / 2;
      const t = planRef.current.settings.defaultWallThickness || 0.15;
      const h = planRef.current.settings.defaultWallHeight || 3.0;
      const targetLvl = Math.max(0, activeLevel);

      const dims: Record<RoomShapePreset, { w: number; d: number; name: string; mat: FloorMaterialId }> = {
        rect: { w: 5, d: 4, name: 'Phòng mới', mat: 'oak_wood' },
        square: { w: 4, d: 4, name: 'Phòng vuông', mat: 'oak_wood' },
        l_shape: { w: 6, d: 5, name: 'Phòng chữ L', mat: 'tile_cream' },
        u_shape: { w: 7, d: 5, name: 'Phòng chữ U', mat: 'tile_cream' },
        corridor: { w: 6, d: 2.4, name: 'Hành lang / Bếp', mat: 'tile_gray' },
        bath: { w: 2.6, d: 2.2, name: 'Phòng tắm / WC', mat: 'tile_gray' },
      };
      const cfg = dims[preset];
      const mkWall = (x1: number, y1: number, x2: number, y2: number): Wall => ({
        id: uid('w'),
        x1, y1, x2, y2,
        thickness: t,
        height: h,
        material: 'plaster_cream',
        color: '#ECE5D6',
        level: targetLvl,
      });

      const newRooms: RoomZone[] = [];
      const newWalls: Wall[] = [];

      if (preset === 'l_shape') {
        newRooms.push(
          { id: uid('r'), name: 'Phòng chữ L (A)', x: ox, y: oy, width: 3.5, depth: 5, floorMaterial: cfg.mat, floorColor: '#ECE5D6', showCeiling: true, floorThickness: 0.12, level: targetLvl },
          { id: uid('r'), name: 'Phòng chữ L (B)', x: ox + 3.5, y: oy + 2.2, width: 2.5, depth: 2.8, floorMaterial: cfg.mat, floorColor: '#ECE5D6', showCeiling: true, floorThickness: 0.12, level: targetLvl }
        );
        newWalls.push(
          mkWall(ox, oy, ox + 3.5, oy),
          mkWall(ox + 3.5, oy, ox + 3.5, oy + 2.2),
          mkWall(ox + 3.5, oy + 2.2, ox + 6, oy + 2.2),
          mkWall(ox + 6, oy + 2.2, ox + 6, oy + 5),
          mkWall(ox + 6, oy + 5, ox, oy + 5),
          mkWall(ox, oy + 5, ox, oy)
        );
      } else if (preset === 'u_shape') {
        newRooms.push(
          { id: uid('r'), name: 'Phòng chữ U', x: ox, y: oy + 2.4, width: 7, depth: 2.6, floorMaterial: cfg.mat, floorColor: '#ECE5D6', showCeiling: true, floorThickness: 0.12, level: targetLvl },
          { id: uid('r'), name: 'Cánh trái', x: ox, y: oy, width: 2.2, depth: 2.4, floorMaterial: cfg.mat, floorColor: '#ECE5D6', showCeiling: true, floorThickness: 0.12, level: targetLvl },
          { id: uid('r'), name: 'Cánh phải', x: ox + 4.8, y: oy, width: 2.2, depth: 2.4, floorMaterial: cfg.mat, floorColor: '#ECE5D6', showCeiling: true, floorThickness: 0.12, level: targetLvl }
        );
        newWalls.push(
          mkWall(ox, oy, ox + 2.2, oy),
          mkWall(ox + 2.2, oy, ox + 2.2, oy + 2.4),
          mkWall(ox + 2.2, oy + 2.4, ox + 4.8, oy + 2.4),
          mkWall(ox + 4.8, oy + 2.4, ox + 4.8, oy),
          mkWall(ox + 4.8, oy, ox + 7, oy),
          mkWall(ox + 7, oy, ox + 7, oy + 5),
          mkWall(ox + 7, oy + 5, ox, oy + 5),
          mkWall(ox, oy + 5, ox, oy)
        );
      } else {
        newRooms.push({
          id: uid('r'),
          name: cfg.name,
          x: ox, y: oy,
          width: cfg.w, depth: cfg.d,
          floorMaterial: cfg.mat,
          floorColor: cfg.mat === 'oak_wood' ? '#DFC6A1' : '#DDE1E6',
          showCeiling: true,
          floorThickness: 0.12,
          level: targetLvl,
        });
        newWalls.push(
          mkWall(ox, oy, ox + cfg.w, oy),
          mkWall(ox + cfg.w, oy, ox + cfg.w, oy + cfg.d),
          mkWall(ox + cfg.w, oy + cfg.d, ox, oy + cfg.d),
          mkWall(ox, oy + cfg.d, ox, oy)
        );
      }

      handleCommitPlan((prev) => ({
        ...prev,
        rooms: [...prev.rooms, ...newRooms],
        walls: [...prev.walls, ...newWalls],
      }));
      setActiveLevel(targetLvl);
      setSelection({ type: 'room', id: newRooms[0].id });
      setTool('select');
    },
    [activeLevel, handleCommitPlan]
  );

  const handleSplitSelectedWall = useCallback(() => {
    if (selection?.type !== 'wall') return;
    const w = planRef.current.walls.find((x) => x.id === selection.id);
    if (!w) return;
    const mid = { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 };
    const res = splitWallAtPoint(w, mid, planRef.current.openings);
    if (!res) return;
    handleCommitPlan((prev) => ({
      ...prev,
      walls: prev.walls.flatMap((x) => (x.id === w.id ? [res.w1, res.w2] : [x])),
      openings: res.updatedOpenings,
    }));
    setSelection({ type: 'wall', id: res.w2.id });
  }, [selection, handleCommitPlan]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selection) return;
    if (selection.type === 'furniture') {
      const f = planRef.current.furniture.find((x) => x.id === selection.id);
      if (!f) return;
      const copy: FurnitureItem = { ...f, id: uid('f'), x: f.x + 0.6, y: f.y + 0.6 };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, copy] }));
      setSelection({ type: 'furniture', id: copy.id });
    } else if (selection.type === 'room') {
      const r = planRef.current.rooms.find((x) => x.id === selection.id);
      if (!r) return;
      const copy: RoomZone = { ...r, id: uid('r'), x: r.x + r.width + 0.5 };
      handleCommitPlan((prev) => ({ ...prev, rooms: [...prev.rooms, copy] }));
      setSelection({ type: 'room', id: copy.id });
    } else if (selection.type === 'wall') {
      const w = planRef.current.walls.find((x) => x.id === selection.id);
      if (!w) return;
      const copy: Wall = { ...w, id: uid('w'), y1: w.y1 + 0.8, y2: w.y2 + 0.8 };
      handleCommitPlan((prev) => ({ ...prev, walls: [...prev.walls, copy] }));
      setSelection({ type: 'wall', id: copy.id });
    }
  }, [selection, handleCommitPlan]);

  const handleCopyRoomsFromBelow = useCallback(() => {
    if (activeLevel <= 0) return;
    const p = planRef.current;
    const lowerWalls = p.walls.filter((w) => (w.level ?? 0) === activeLevel - 1 && !w.isFence);
    const lowerRooms = p.rooms.filter((r) => (r.level ?? 0) === activeLevel - 1);
    if (lowerWalls.length === 0 && lowerRooms.length === 0) return;
    const copiedWalls = lowerWalls.map((w) => ({ ...w, id: uid('w'), level: activeLevel }));
    const copiedRooms = lowerRooms.map((r) => ({ ...r, id: uid('r'), level: activeLevel }));
    handleCommitPlan((prev) => ({
      ...prev,
      walls: [...prev.walls, ...copiedWalls],
      rooms: [...prev.rooms, ...copiedRooms],
    }));
  }, [activeLevel, handleCommitPlan]);

  const handleAutoGenerateFoundations = useCallback(() => {
    handleCommitPlan((prev) => ({
      ...prev,
      foundations: generateAutoFoundations(prev),
      settings: { ...prev.settings, showExcavation: true },
    }));
    setPhase('foundation');
    setViewMode('3d');
  }, [handleCommitPlan]);

  const handleAutoGenerateRoof = useCallback(
    (kind: RoofKind) => {
      const rf = generateAutoRoof(planRef.current, kind);
      if (!rf) return;
      handleCommitPlan((prev) => ({
        ...prev,
        roofs: [rf],
        settings: { ...prev.settings, showRoofs: true },
      }));
      setSelection({ type: 'roof', id: rf.id });
      setPhase('roof');
      setViewMode('3d');
    },
    [handleCommitPlan]
  );

  const handleDimModeChange = useCallback(
    (nextMode: DimMode) => {
      setDimMode(nextMode);
      handleCommitPlan((prev) => ({
        ...prev,
        settings: { ...prev.settings, autoDimMode: nextMode },
      }));
    },
    [handleCommitPlan]
  );

  const handleAddFurnitureCenter = useCallback(
    (kind: FurnitureKind) => {
      const b = computePlanBounds(plan);
      const jitter = (plan.furniture.length % 5) * 0.22 - 0.44;
      handleAddFurnitureAt(
        kind,
        Math.round((b.cx + jitter) * 20) / 20,
        Math.round((b.cy + jitter) * 20) / 20
      );
    },
    [plan, handleAddFurnitureAt]
  );

  const handleApplyWallMaterial = useCallback(
    (material: WallMaterialId, color: string) => {
      setPaintConfig((prev) => ({ ...prev, wallMat: material, color }));
      if (selection?.type === 'wall') {
        handleCommitPlan((prev) => ({
          ...prev,
          walls: prev.walls.map((w) => (w.id === selection.id ? { ...w, material, color } : w)),
        }));
      } else {
        handleCommitPlan((prev) => ({
          ...prev,
          walls: prev.walls.map((w) => (w.isFence ? w : { ...w, material, color })),
        }));
      }
    },
    [selection, handleCommitPlan]
  );

  const handleApplyFloorMaterial = useCallback(
    (floorMaterial: FloorMaterialId, floorColor: string) => {
      setPaintConfig((prev) => ({ ...prev, floorMat: floorMaterial, color: floorColor }));
      if (selection?.type === 'room') {
        handleCommitPlan((prev) => ({
          ...prev,
          rooms: prev.rooms.map((r) =>
            r.id === selection.id ? { ...r, floorMaterial, floorColor } : r
          ),
        }));
      } else if (plan.rooms[0]) {
        const firstId = plan.rooms[0].id;
        handleCommitPlan((prev) => ({
          ...prev,
          rooms: prev.rooms.map((r) => (r.id === firstId ? { ...r, floorMaterial, floorColor } : r)),
        }));
      }
    },
    [selection, plan.rooms, handleCommitPlan]
  );

  const handleLoadTemplate = useCallback(
    (templateId: string) => {
      const tpl = PLAN_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return;
      const next = tpl.create();
      next.id = `plan_${Date.now()}`;
      setPlan(next);
      setActiveId(next.id);
      setHistoryPast([]);
      setHistoryFuture([]);
      setSelection(null);
      persistPlan(next);
      setViewMode('3d');
    },
    [persistPlan]
  );

  const handleManualSave = () => {
    persistPlan(plan);
    setSaveToast(true);
    window.setTimeout(() => setSaveToast(false), 1800);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleManualSave();
        return;
      }
      if (viewMode === 'walk') return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!selection) return;
        e.preventDefault();
        if (selection.type === 'furniture') {
          handleCommitPlan((p) => ({ ...p, furniture: p.furniture.filter((f) => f.id !== selection.id) }));
        } else if (selection.type === 'wall') {
          handleCommitPlan((p) => ({
            ...p,
            walls: p.walls.filter((w) => w.id !== selection.id),
            openings: p.openings.filter((o) => o.wallId !== selection.id),
          }));
        } else if (selection.type === 'opening') {
          handleCommitPlan((p) => ({ ...p, openings: p.openings.filter((o) => o.id !== selection.id) }));
        } else if (selection.type === 'dimension') {
          handleCommitPlan((p) => ({ ...p, dimensions: p.dimensions.filter((d) => d.id !== selection.id) }));
        } else if (selection.type === 'room') {
          handleCommitPlan((p) => ({ ...p, rooms: p.rooms.filter((r) => r.id !== selection.id) }));
        } else if (selection.type === 'roof') {
          handleCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).filter((r) => r.id !== selection.id) }));
        } else if (selection.type === 'foundation') {
          handleCommitPlan((p) => ({
            ...p,
            foundations: (p.foundations || []).filter((f) => f.id !== selection.id),
          }));
        } else if (selection.type === 'mep') {
          handleCommitPlan((p) => ({
            ...p,
            mepRuns: (p.mepRuns || []).filter((m) => m.id !== selection.id),
          }));
        }
        setSelection(null);
        return;
      }

      const k = e.key.toLowerCase();
      // In 3D select mode, Unity-style W/E/R switch Transform gizmo (Translate / Rotate / Scale)
      if (viewMode === '3d' && tool === 'select' && selection?.type === 'furniture') {
        if (k === 'w') { setGizmoMode('translate'); return; }
        if (k === 'e') { setGizmoMode('rotate'); return; }
        if (k === 'r') { setGizmoMode('scale'); return; }
      }

      if (viewMode === '2d' || viewMode === '3d') {
        if (k === 'v') setTool('select');
        else if (k === 'w') setTool('wall');
        else if (k === 'p') setTool('partition');
        else if (k === 'f') setTool('fence');
        else if (k === 'r' && viewMode === '2d') setTool('room');
        else if (k === 'd') setTool('door');
        else if (k === 'g') setTool('window');
        else if (k === 'm') setTool('dimension');
        else if (k === 'b') setTool('paint');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, tool, selection, handleUndo, handleRedo, handleCommitPlan]);

  const CAD_TOOLS: Array<{ id: ToolMode; label: string; short: string; keyHint: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'select', label: 'Chọn / Di chuyển', short: 'Chọn', keyHint: 'V', icon: MousePointer2 },
    { id: 'wall', label: 'Vẽ tường chịu lực', short: 'Tường', keyHint: 'W', icon: PenLine },
    { id: 'partition', label: 'Vẽ vách ngăn', short: 'Vách', keyHint: 'P', icon: Columns2 },
    { id: 'fence', label: 'Vẽ tường rào sân vườn', short: 'Rào', keyHint: 'F', icon: Fence },
    { id: 'column', label: 'Đặt cột kết cấu BTCT', short: 'Cột', keyHint: 'C', icon: Columns3 },
    { id: 'beam', label: 'Vẽ dầm kết cấu BTCT', short: 'Dầm', keyHint: 'J', icon: Minus },
    { id: 'room', label: 'Tạo phòng nhanh (2D)', short: 'Phòng', keyHint: 'R', icon: Square },
    { id: 'void', label: 'Tạo lỗ trống sàn / Thông tầng', short: 'Lỗ trống', keyHint: 'O', icon: Scissors },
    { id: 'door', label: 'Đặt cửa đi', short: 'Cửa đi', keyHint: 'D', icon: DoorOpen },
    { id: 'window', label: 'Đặt cửa sổ / Vách kính', short: 'Cửa sổ', keyHint: 'G', icon: Grid2x2 },
    { id: 'mep_run', label: 'Vẽ tuyến dây điện / ống nước MEP', short: 'Điện/Nước', keyHint: 'N', icon: Cable },
    { id: 'foundation', label: 'Đặt móng / Đà kiềng', short: 'Móng', keyHint: 'K', icon: Shovel },
    { id: 'roof', label: 'Vẽ mái nhà', short: 'Mái', keyHint: 'H', icon: Home },
    { id: 'dimension', label: 'Đo kích thước Dim (Tim / Lọt lòng / Phủ bì)', short: 'Đo Dim', keyHint: 'M', icon: Ruler },
    { id: 'paint', label: 'Đổ màu & vật liệu', short: 'Đổ màu', keyHint: 'B', icon: PaintBucket },
    { id: 'delete', label: 'Xóa đối tượng', short: 'Xóa', keyHint: 'Del', icon: Eraser },
  ];

  const closeMobileDrawers = () => {
    if (window.innerWidth < 1024) {
      setLeftOpen(false);
      setRightOpen(false);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F4F5F7]">
      {/* TOP BAR (responsive desktop + mobile) */}
      <header className="h-[50px] shrink-0 border-b border-[#E2E6EC] bg-white px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[15px] sm:text-[16px] font-bold tracking-tight text-[#171E29] whitespace-nowrap">
            HomePlan 3D
          </span>
        </div>

        {/* Mode Switcher */}
        <nav className="flex items-center gap-0.5 sm:gap-1 rounded-lg bg-[#F1F3F6] p-0.5 sm:p-1 shrink-0">
          {(
            [
              { id: '2d', label: '2D', full: 'Mặt bằng 2D', icon: Grid2x2 },
              { id: '3d', label: '3D', full: 'Phối cảnh 3D', icon: Box },
              { id: 'walk', label: 'Đi bộ', full: 'Đi bộ 3D', icon: Footprints },
              { id: 'svg', label: 'SVG', full: 'Lớp SVG', icon: Layers },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`flex items-center gap-1.5 rounded-md px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#556274] hover:text-[#171E29]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{m.full}</span>
                <span className="md:hidden">{m.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 relative">
          {clashes.length > 0 && (
            <button
              type="button"
              onClick={() => setClashOpen((v) => !v)}
              title="Xem cảnh báo chồng chéo vật liệu"
              className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span className="font-mono-num">{clashes.length}</span>
              <span className="hidden md:inline">chồng chéo</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyPast.length === 0}
            title="Hoàn tác (Ctrl+Z)"
            className="p-1.5 sm:p-2 rounded-lg text-[#475569] hover:bg-[#F1F3F6] disabled:opacity-30"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyFuture.length === 0}
            title="Làm lại (Ctrl+Y)"
            className="p-1.5 sm:p-2 rounded-lg text-[#475569] hover:bg-[#F1F3F6] disabled:opacity-30 hidden sm:flex"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setProjectsOpen(true)}
            title="Quản lý dự án"
            className="flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] px-2 sm:px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F5F7FA] whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Dự án</span>
          </button>
          <button
            type="button"
            onClick={handleManualSave}
            className="flex items-center gap-1 rounded-lg bg-[#171E29] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-white hover:bg-[#263245] whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{saveToast ? 'Đã lưu' : 'Lưu'}</span>
          </button>
        </div>
      </header>

      {/* CONSTRUCTION WORKFLOW + MULTI-FLOOR LEVEL BAR */}
      {(viewMode === '2d' || viewMode === '3d') && (
        <div className="h-[38px] shrink-0 border-b border-[#E2E6EC] bg-[#FAFBFC] px-2.5 sm:px-4 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[11px] font-medium text-[#64748B] mr-0.5 hidden sm:inline">Tầng:</span>
            {levels.map((lv) => {
              const isAct = activeLevel === lv.index;
              const elevLabel = lv.elevation < 0 ? `${lv.elevation.toFixed(1)}m` : lv.elevation === 0 ? '+0.0m' : `+${lv.elevation.toFixed(1)}m`;
              return (
                <button
                  key={lv.index}
                  type="button"
                  onClick={() => {
                    setActiveLevel(lv.index);
                    setShowAllLevels(false);
                    if (lv.index === -1) setPhase('foundation');
                  }}
                  title={`${lv.name} · Cao độ ${elevLabel} · Cao tầng ${lv.height.toFixed(2)}m`}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap flex items-center gap-1 ${
                    isAct && !showAllLevels
                      ? lv.index === -1 ? 'bg-amber-700 text-white' : 'bg-[#1E5EFF] text-white'
                      : isAct
                      ? 'bg-[#1E5EFF]/15 text-[#1E5EFF]'
                      : lv.index === -1 ? 'text-amber-800 hover:bg-amber-50' : 'text-[#475569] hover:bg-[#E9EDF2]'
                  }`}
                >
                  <span>{lv.name}</span>
                  <span className={`text-[9.5px] font-mono-num ${isAct && !showAllLevels ? 'text-white/80' : 'text-[#64748B]'}`}>
                    {elevLabel}
                  </span>
                </button>
              );
            })}
            {activeLevel >= 0 && (
              <label
                className="hidden sm:flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[#DCE1E8] bg-white text-[10px] text-[#64748B] whitespace-nowrap"
                title="Chiều cao tầng đang chọn (tự động cộng dồn cao độ các tầng trên)"
              >
                Cao:
                <input
                  type="number"
                  step={0.1}
                  min={2.2}
                  max={6.0}
                  value={levels.find((l) => l.index === activeLevel)?.height ?? 3.0}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) handleUpdateLevelHeight(activeLevel, val);
                  }}
                  className="w-10 text-[10.5px] font-mono-num font-semibold text-[#171E29] bg-transparent outline-none text-right"
                />
                m
              </label>
            )}
            <button
              type="button"
              onClick={handleAddLevel}
              title="Thêm tầng mới"
              className="flex items-center gap-0.5 px-1.5 py-1 rounded-md border border-[#DCE1E8] bg-white text-[10.5px] font-medium text-[#334155] hover:bg-[#EEF2F6] whitespace-nowrap"
            >
              <Plus className="w-3 h-3" /> Tầng
            </button>
            {activeLevel > 0 && (
              <button
                type="button"
                onClick={() => handleDeleteLevel(activeLevel)}
                title={`Xóa ${levels.find((l) => l.index === activeLevel)?.name ?? 'tầng này'}`}
                className="flex items-center gap-0.5 px-1.5 py-1 rounded-md border border-red-200 bg-red-50 text-[10.5px] font-medium text-red-700 hover:bg-red-100 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" /> Xóa tầng
              </button>
            )}
            {viewMode === '3d' && levels.length > 1 && (
              <button
                type="button"
                onClick={() => setShowAllLevels((v) => !v)}
                className={`px-2 py-1 rounded-md text-[10.5px] font-medium whitespace-nowrap ${
                  showAllLevels ? 'bg-[#171E29] text-white' : 'bg-[#EEF2F6] text-[#334155]'
                }`}
              >
                {showAllLevels ? 'Tất cả tầng' : '1 tầng'}
              </button>
            )}
            {activeLevel > 0 && (
              <button
                type="button"
                onClick={handleCopyRoomsFromBelow}
                title="Sao chép cả phòng (sàn) và tường bao từ tầng ngay dưới"
                className="flex items-center gap-1 px-2 py-1 rounded-md border border-[#DCE1E8] bg-white text-[10.5px] font-medium text-[#334155] hover:bg-[#EEF2F6] whitespace-nowrap"
              >
                <Copy className="w-3 h-3" /> Chép phòng & tường dưới
              </button>
            )}
            <div className="w-px h-4 bg-[#D8DDE5] mx-1 hidden sm:block" />
            <span className="text-[11px] font-medium text-[#64748B] mr-0.5 hidden md:inline">Thi công:</span>
            {PHASE_LABELS.map((p) => {
              const active = phase === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  title={p.desc}
                  onClick={() => setPhase(p.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#171E29] text-white'
                      : 'text-[#475569] hover:bg-[#E9EDF2] hover:text-[#171E29]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setRightOpen(false);
                setLeftOpen((v) => !v);
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium ${
                leftOpen ? 'border-[#1E5EFF] bg-[#1E5EFF]/8 text-[#171E29]' : 'border-[#DCE1E8] bg-white text-[#334155]'
              }`}
            >
              <PanelLeftOpen className="w-3.5 h-3.5" /> Thư viện
            </button>
            <button
              type="button"
              onClick={() => {
                setLeftOpen(false);
                setRightOpen((v) => !v);
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium ${
                rightOpen ? 'border-[#1E5EFF] bg-[#1E5EFF]/8 text-[#171E29]' : 'border-[#DCE1E8] bg-white text-[#334155]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Thuộc tính
            </button>
          </div>
        </div>
      )}

      {/* Clash Warnings Popover */}
      {clashOpen && clashes.length > 0 && (
        <div className="fixed top-[54px] right-4 z-50 w-[320px] max-w-[92vw] rounded-xl border border-amber-300 bg-white shadow-xl overflow-hidden">
          <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-900">
              Cảnh báo chồng chéo ({clashes.length})
            </span>
            <button
              type="button"
              onClick={() => setClashOpen(false)}
              className="text-[11px] text-amber-700 hover:underline"
            >
              Đóng
            </button>
          </div>
          <div className="max-h-[260px] overflow-y-auto divide-y divide-[#EEF1F5]">
            {clashes.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveLevel(c.level);
                  if (c.target) setSelection(c.target);
                  setClashOpen(false);
                }}
                className="w-full px-3 py-2 text-left hover:bg-[#FFFBEB] transition-colors"
              >
                <div className="text-[11px] font-semibold text-[#171E29]">{c.title}</div>
                <div className="text-[10px] text-[#64748B] mt-0.5 leading-snug">{c.description}</div>
                <div className="text-[9.5px] text-amber-700 mt-0.5">
                  Tầng {c.level + 1} · Bấm để nhảy tới & chọn đối tượng
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MAIN STUDIO WORKSPACE */}
      <main className="flex-1 flex overflow-hidden relative">
        {/* Labeled Left CAD Tool Rail (icon + clear Vietnamese text underneath!) */}
        {(viewMode === '2d' || viewMode === '3d') && (
          <div className="w-[62px] sm:w-[68px] shrink-0 border-r border-[#E2E6EC] bg-white flex flex-col items-center py-1.5 px-1 gap-0.5 overflow-y-auto studio-scroll">
            {CAD_TOOLS.map((t) => {
              const Icon = t.icon;
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  title={`${t.label} (${t.keyHint})`}
                  className={`w-full rounded-lg py-1.5 px-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors shrink-0 ${
                    active ? 'bg-[#1E5EFF] text-white shadow-sm' : 'text-[#475569] hover:bg-[#F1F3F6] hover:text-[#171E29]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[9.5px] font-medium leading-tight text-center">{t.short}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Mobile backdrop when overlay drawer is open */}
        {(leftOpen || rightOpen) && (viewMode === '2d' || viewMode === '3d') && (
          <div
            className="fixed inset-0 top-[88px] bg-black/30 z-20 lg:hidden"
            onClick={closeMobileDrawers}
          />
        )}

        {/* Left Catalog Drawer (overlay on < lg, pinned on lg+) */}
        {leftOpen && (viewMode === '2d' || viewMode === '3d') && (
          <div className="fixed lg:static inset-y-0 top-[88px] left-0 z-30 lg:z-auto h-[calc(100vh-88px)] lg:h-full shadow-xl lg:shadow-none">
            <CatalogPanel
              tool={tool}
              phase={phase}
              selection={selection}
              activeOpeningKind={activeOpeningKind}
              customModels={customModels}
              onSelectOpeningKind={(kind, t) => {
                setActiveOpeningKind(kind);
                setTool(t);
              }}
              onAddFurniture={handleAddFurnitureCenter}
              onAddRoomPreset={handleAddRoomPreset}
              onStartRoof={(rk) => {
                setActiveRoofKind(rk);
                setPhase('roof');
                setTool('roof');
              }}
              onStartFoundation={(fk) => {
                setActiveFoundationKind(fk);
                setActiveLevel(-1);
                setPhase('foundation');
                setTool('foundation');
              }}
              onQuickMepPlace={handleQuickMepPlace}
              onAddCustomModel={handleAddCustomModel}
              onAddBuiltinGlb={handleAddBuiltinGlb}
              onImportGlbFile={handleImportGlbFile}
              onImportGlbUrl={handleImportGlbUrl}
              onDeleteCustomModel={handleDeleteCustomModel}
              onLoadTemplate={handleLoadTemplate}
              onApplyWallMaterial={handleApplyWallMaterial}
              onApplyFloorMaterial={handleApplyFloorMaterial}
              onCloseMobile={() => setLeftOpen(false)}
            />
          </div>
        )}

        {/* Center Unobstructed Viewport */}
        <div className="flex-1 relative overflow-hidden min-w-0">
          {/* Stacked Contextual Floating Tool Strips (zero overlap) */}
          {(viewMode === '2d' || viewMode === '3d') && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5 max-w-[92vw]">
              {tool === 'paint' && (
                <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-[#D8DDE5] bg-white/96 px-3 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <span className="text-[11px] font-semibold text-[#171E29] whitespace-nowrap">Đổ màu:</span>
                  <input
                    type="color"
                    value={paintConfig.color}
                    onChange={(e) => setPaintConfig((p) => ({ ...p, color: e.target.value }))}
                    title="Chọn màu tùy ý"
                    className="w-6 h-6 rounded border border-[#CBD5E1] cursor-pointer shrink-0"
                  />
                  {['#F3F2EE', '#ECE5D6', '#DCE7F0', '#E4EFE4', '#D6B898', '#9C968C', '#475569', '#B85042', '#2E5E4E'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPaintConfig((p) => ({ ...p, color: c }))}
                      style={{ backgroundColor: c }}
                      className={`w-5 h-5 rounded-full border shrink-0 ${paintConfig.color.toLowerCase() === c.toLowerCase() ? 'ring-2 ring-[#1E5EFF] border-white' : 'border-black/20'}`}
                    />
                  ))}
                  <select
                    value={paintConfig.wallMat}
                    onChange={(e) => setPaintConfig((p) => ({ ...p, wallMat: e.target.value as WallMaterialId }))}
                    className="rounded border border-[#DCE1E8] bg-[#F8F9FB] px-1.5 py-0.5 text-[11px] text-[#171E29]"
                    title="Vật liệu tường"
                  >
                    {WALL_MATERIALS.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                  <select
                    value={paintConfig.floorMat}
                    onChange={(e) => setPaintConfig((p) => ({ ...p, floorMat: e.target.value as FloorMaterialId }))}
                    className="rounded border border-[#DCE1E8] bg-[#F8F9FB] px-1.5 py-0.5 text-[11px] text-[#171E29]"
                    title="Vật liệu sàn"
                  >
                    {FLOOR_MATERIALS.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {tool === 'dimension' && (
                <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-[#D8DDE5] bg-white/96 px-2.5 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <span className="text-[11px] font-semibold text-[#171E29] mr-1 whitespace-nowrap">Chế độ Dim:</span>
                  {(
                    [
                      { id: 'center', label: 'Tim tường' },
                      { id: 'clear', label: 'Lọt lòng (LL)' },
                      { id: 'outer', label: 'Phủ bì (PB)' },
                    ] as const
                  ).map((dm) => (
                    <button
                      key={dm.id}
                      type="button"
                      onClick={() => handleDimModeChange(dm.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        dimMode === dm.id
                          ? 'bg-[#1E5EFF] text-white'
                          : 'text-[#475569] hover:bg-[#F1F3F6]'
                      }`}
                    >
                      {dm.label}
                    </button>
                  ))}
                </div>
              )}

              {(phase === 'foundation' || tool === 'foundation') && (
                <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-amber-200 bg-white/96 px-2.5 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <span className="text-[11px] font-semibold text-amber-900 whitespace-nowrap">Móng:</span>
                  {(Object.keys(FOUNDATION_DEFS) as FoundationKind[]).map((fk) => (
                    <button
                      key={fk}
                      type="button"
                      onClick={() => {
                        setActiveFoundationKind(fk);
                        setTool('foundation');
                      }}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        activeFoundationKind === fk && tool === 'foundation'
                          ? 'bg-amber-600 text-white'
                          : 'bg-[#F8FAFC] text-[#334155] hover:bg-amber-50'
                      }`}
                    >
                      {FOUNDATION_DEFS[fk].short}
                    </button>
                  ))}
                  <div className="w-px h-4 bg-[#E2E6EC] mx-0.5 shrink-0" />
                  <button
                    type="button"
                    onClick={handleAutoGenerateFoundations}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#171E29] text-white text-[11px] font-semibold hover:bg-[#263245] whitespace-nowrap"
                  >
                    <Wand2 className="w-3 h-3" /> Tự sinh móng & hố đào
                  </button>
                </div>
              )}

              {(phase === 'roof' || tool === 'roof') && (
                <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-orange-200 bg-white/96 px-2.5 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <span className="text-[11px] font-semibold text-orange-900 whitespace-nowrap">Mái:</span>
                  {(Object.keys(ROOF_DEFS) as RoofKind[]).map((rk) => (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => {
                        setActiveRoofKind(rk);
                        setTool('roof');
                      }}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        activeRoofKind === rk
                          ? 'bg-orange-600 text-white'
                          : 'bg-[#F8FAFC] text-[#334155] hover:bg-orange-50'
                      }`}
                    >
                      {ROOF_DEFS[rk].name}
                    </button>
                  ))}
                  <div className="w-px h-4 bg-[#E2E6EC] mx-0.5 shrink-0" />
                  <button
                    type="button"
                    onClick={() => handleAutoGenerateRoof(activeRoofKind)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#171E29] text-white text-[11px] font-semibold hover:bg-[#263245] whitespace-nowrap"
                  >
                    <Wand2 className="w-3 h-3" /> Tự tạo mái khớp nhà
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCommitPlan((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, showRoofs: prev.settings.showRoofs === false ? true : false },
                      }))
                    }
                    className="px-2 py-1 rounded-lg border border-[#DCE1E8] bg-white text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap"
                  >
                    {plan.settings.showRoofs === false ? 'Hiện mái' : 'Ẩn mái'}
                  </button>
                </div>
              )}

              {(phase === 'mep' || tool === 'mep_run') && (
                <div className="pointer-events-auto flex flex-col gap-1.5 rounded-xl border border-sky-200 bg-white/97 px-3 py-2 shadow-lg max-w-full overflow-x-auto">
                  {/* Step 1 + 2: Surface (Sàn / Vách / Trần) & System */}
                  <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                    <span className="text-[10.5px] font-bold text-sky-900 whitespace-nowrap">1. Mặt phẳng:</span>
                    {(['floor', 'wall', 'ceiling'] as MepHostSurface[]).map((hs) => (
                      <button
                        key={hs}
                        type="button"
                        onClick={() => handleSelectMepHost(hs)}
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap ${
                          activeMepHost === hs ? 'bg-sky-600 text-white' : 'bg-[#F1F5F9] text-[#334155] hover:bg-sky-50'
                        }`}
                      >
                        {MEP_HOST_DEFS[hs].short}
                      </button>
                    ))}
                    <div className="w-px h-4 bg-[#E2E6EC] mx-0.5 shrink-0" />
                    <span className="text-[10.5px] font-bold text-sky-900 whitespace-nowrap">2. Hệ:</span>
                    {(Object.keys(MEP_SYSTEM_DEFS) as MepSystem[]).map((sys) => {
                      const def = MEP_SYSTEM_DEFS[sys];
                      const act = activeMepSystem === sys;
                      return (
                        <button
                          key={sys}
                          type="button"
                          onClick={() => {
                            setActiveMepSystem(sys);
                            const lvH = levels.find((l) => l.index === activeLevel)?.height ?? 3.0;
                            setActiveMepElevation(MEP_HOST_DEFS[activeMepHost].defaultElev(lvH, sys));
                          }}
                          className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap ${
                            act ? 'bg-[#171E29] text-white' : 'bg-[#F8FAFC] text-[#334155] hover:bg-sky-50'
                          }`}
                        >
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: def.color }} />
                          {def.short}
                        </button>
                      );
                    })}
                  </div>
                  {/* Step 3 + 4: Quick Source/Terminal + Route in 2D/3D or Auto-Connect */}
                  <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap border-t border-[#F1F5F9] pt-1.5">
                    <span className="text-[10.5px] font-bold text-sky-900 whitespace-nowrap">3. Thiết bị:</span>
                    {MEP_QUICK_DEVICES.slice(0, 5).map((d) => (
                      <button
                        key={d.kind}
                        type="button"
                        onClick={() => handleQuickMepPlace(d.kind, d.system, d.host)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap border ${
                          d.role === 'source'
                            ? 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100'
                            : 'border-[#DCE1E8] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                        }`}
                      >
                        + {d.name}
                      </button>
                    ))}
                    <div className="w-px h-4 bg-[#E2E6EC] mx-0.5 shrink-0" />
                    <button
                      type="button"
                      onClick={() => {
                        setMepConnectFromId(null);
                        setTool((t) => (t === 'mep_run' ? 'select' : 'mep_run'));
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap ${
                        tool === 'mep_run' ? 'bg-[#1E5EFF] text-white' : 'border border-[#DCE1E8] bg-white text-[#171E29]'
                      }`}
                    >
                      {tool === 'mep_run' ? `Đang vẽ (${MEP_HOST_DEFS[activeMepHost].short} ${activeMepElevation.toFixed(2)}m)` : '4. Vẽ ống/dây (2D/3D)'}
                    </button>
                    <button
                      type="button"
                      disabled={selection?.type !== 'furniture' && !mepConnectFromId}
                      onClick={() => {
                        if (mepConnectFromId) {
                          setMepConnectFromId(null);
                        } else if (selection?.type === 'furniture') {
                          setTool('select');
                          setMepConnectFromId(selection.id);
                        }
                      }}
                      title="Chọn 1 thiết bị nguồn trước, bấm nút này rồi click thiết bị đầu cuối để tự đi ống vuông góc!"
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap disabled:opacity-40 ${
                        mepConnectFromId ? 'bg-emerald-600 text-white' : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <Link2 className="w-3 h-3" />
                      {mepConnectFromId ? 'Chọn thiết bị đích...' : 'Tự nối nguồn → đích'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Left-edge Snap Magnet Button (Home Designer 3D style!) */}
          {(viewMode === '2d' || viewMode === '3d') && (
            <button
              type="button"
              onClick={() =>
                handleCommitPlan((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, snapToWalls: !prev.settings.snapToWalls, snapToGrid: !prev.settings.snapToWalls },
                }))
              }
              title={plan.settings.snapToWalls ? 'Đang bật bắt điểm nam châm' : 'Đang tắt bắt điểm'}
              className={`absolute left-3 top-14 z-10 w-9 h-9 rounded-xl shadow-md flex items-center justify-center transition-colors ${
                plan.settings.snapToWalls ? 'bg-[#1E5EFF] text-white' : 'bg-white text-[#64748B] border border-[#DCE1E8]'
              }`}
            >
              <Magnet className="w-4.5 h-4.5" />
            </button>
          )}

          {/* Right-edge Floor Badge + Up/Down Switcher (Home Designer 3D style!) */}
          {(viewMode === '2d' || viewMode === '3d') && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-1">
              <div className={`px-2 py-1.5 rounded-xl text-[11px] font-bold shadow-md ${activeLevel === -1 ? 'bg-amber-700 text-white' : 'bg-[#1E293B] text-white'}`}>
                {activeLevel === -1 ? 'Móng' : activeLevel === 0 ? 'GF' : `F${activeLevel + 1}`}
              </div>
              <div className="flex flex-col rounded-xl bg-[#1E293B]/92 text-white shadow-md overflow-hidden">
                <button
                  type="button"
                  disabled={activeLevel >= Math.max(...levels.map((l) => l.index))}
                  onClick={() => {
                    const higher = levels.filter((l) => l.index > activeLevel);
                    if (higher[0]) {
                      setActiveLevel(higher[0].index);
                      setShowAllLevels(false);
                    }
                  }}
                  className="p-1.5 hover:bg-white/15 disabled:opacity-30"
                  title="Lên tầng trên"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <div className="h-px bg-white/15" />
                <button
                  type="button"
                  disabled={activeLevel <= Math.min(...levels.map((l) => l.index))}
                  onClick={() => {
                    const lower = levels.filter((l) => l.index < activeLevel);
                    if (lower.length > 0) {
                      const next = lower[lower.length - 1];
                      setActiveLevel(next.index);
                      setShowAllLevels(false);
                      if (next.index === -1) setPhase('foundation');
                    }
                  }}
                  className="p-1.5 hover:bg-white/15 disabled:opacity-30"
                  title="Xuống tầng dưới / Tầng Móng"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Top-Right Contextual Quick Action Pill (Duplicate / Split Breakpoint / Delete!) */}
          {(viewMode === '2d' || viewMode === '3d') && selection && (
            <div className="absolute top-3 right-14 z-10 flex items-center gap-1 rounded-xl bg-[#1E293B]/92 px-2 py-1 text-white shadow-lg">
              {selection.type === 'wall' && (
                <button
                  type="button"
                  onClick={handleSplitSelectedWall}
                  title="Tách đôi tường tạo điểm gãy kéo bẻ góc tùy ý"
                  className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/15 text-[11px] font-medium"
                >
                  <Scissors className="w-3.5 h-3.5 text-sky-300" />
                  <span className="hidden sm:inline">Tách điểm gãy</span>
                </button>
              )}
              {selection.type === 'room' && (
                <button
                  type="button"
                  onClick={() => setRoomSelectMode((m) => (m === 'both' ? 'floor' : 'both'))}
                  className="px-2 py-1 rounded-lg hover:bg-white/15 text-[11px] font-medium"
                  title="Chuyển đổi chọn cả nền + tường bao hoặc chỉ nền"
                >
                  {roomSelectMode === 'both' ? 'Nền + Tường' : 'Chỉ nền'}
                </button>
              )}
              {(selection.type === 'furniture' || selection.type === 'room' || selection.type === 'wall') && (
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  title="Nhân bản đối tượng"
                  className="p-1.5 rounded-lg hover:bg-white/15"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
                }}
                title="Xóa đối tượng"
                className="p-1.5 rounded-lg hover:bg-red-500/30 text-red-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Bottom-Center Floating Numeric Editor Pill (Home Designer 3D exact pattern!) */}
          {viewMode === '2d' && selection?.type === 'wall' && (() => {
            const w = plan.walls.find((x) => x.id === selection.id);
            if (!w) return null;
            const len = wallLength(w);
            return (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-10 flex items-center gap-4 rounded-xl bg-[#1E293B]/92 px-4 py-2 text-white shadow-xl">
                <label className="flex flex-col text-[10px] text-slate-300">
                  Độ dày (cm)
                  <input
                    type="number"
                    step={1}
                    min={5}
                    max={50}
                    value={Math.round(w.thickness * 100)}
                    onChange={(e) => {
                      const cm = parseFloat(e.target.value);
                      if (!Number.isNaN(cm) && cm >= 5) {
                        handleCommitPlan((prev) => ({
                          ...prev,
                          walls: prev.walls.map((x) => (x.id === w.id ? { ...x, thickness: cm / 100 } : x)),
                        }));
                      }
                    }}
                    className="w-16 bg-transparent border-b border-slate-500 text-sm font-mono-num font-semibold text-white outline-none focus:border-sky-400"
                  />
                </label>
                <label className="flex flex-col text-[10px] text-slate-300">
                  Chiều dài (m)
                  <input
                    type="number"
                    step={0.1}
                    min={0.3}
                    max={40}
                    value={Math.round(len * 100) / 100}
                    onChange={(e) => {
                      const nl = parseFloat(e.target.value);
                      if (!Number.isNaN(nl) && nl >= 0.3 && len > 0.05) {
                        const ux = (w.x2 - w.x1) / len;
                        const uy = (w.y2 - w.y1) / len;
                        handleCommitPlan((prev) => ({
                          ...prev,
                          walls: prev.walls.map((x) =>
                            x.id === w.id
                              ? { ...x, x2: Math.round((w.x1 + ux * nl) * 100) / 100, y2: Math.round((w.y1 + uy * nl) * 100) / 100 }
                              : x
                          ),
                        }));
                      }
                    }}
                    className="w-20 bg-transparent border-b border-slate-500 text-sm font-mono-num font-semibold text-white outline-none focus:border-sky-400"
                  />
                </label>
              </div>
            );
          })()}

          {viewMode === '2d' && selection?.type === 'room' && (() => {
            const r = plan.rooms.find((x) => x.id === selection.id);
            if (!r) return null;
            const lv = levels.find((l) => l.index === (r.level ?? 0));
            return (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-10 flex items-center gap-4 rounded-xl bg-[#1E293B]/92 px-4 py-2 text-white shadow-xl">
                <label className="flex flex-col text-[10px] text-slate-300">
                  Độ dày sàn (cm)
                  <input
                    type="number"
                    step={1}
                    min={0}
                    max={40}
                    value={Math.round((r.floorThickness ?? 0.12) * 100)}
                    onChange={(e) => {
                      const cm = parseFloat(e.target.value);
                      if (!Number.isNaN(cm) && cm >= 0) {
                        handleCommitPlan((prev) => ({
                          ...prev,
                          rooms: prev.rooms.map((x) => (x.id === r.id ? { ...x, floorThickness: cm / 100 } : x)),
                        }));
                      }
                    }}
                    className="w-16 bg-transparent border-b border-slate-500 text-sm font-mono-num font-semibold text-white outline-none focus:border-sky-400"
                  />
                </label>
                <label className="flex flex-col text-[10px] text-slate-300">
                  Chiều cao phòng (m)
                  <input
                    type="number"
                    step={0.1}
                    min={2.2}
                    max={6.0}
                    value={lv?.height ?? 3.0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) handleUpdateLevelHeight(r.level ?? 0, val);
                    }}
                    className="w-20 bg-transparent border-b border-slate-500 text-sm font-mono-num font-semibold text-white outline-none focus:border-sky-400"
                  />
                </label>
                <div className="flex flex-col text-[10px] text-slate-300 pl-2 border-l border-white/15">
                  Diện tích
                  <span className="text-sm font-mono-num font-semibold text-emerald-300">
                    {(r.width * r.depth).toFixed(1)} m²
                  </span>
                </div>
              </div>
            );
          })()}

          {viewMode === '2d' && (
            <Canvas2D
              plan={plan}
              tool={tool}
              phase={phase}
              activeLevel={activeLevel}
              clashIds={clashIds}
              activeOpeningKind={activeOpeningKind}
              dimMode={dimMode}
              activeMepSystem={activeMepSystem}
              activeMepHost={activeMepHost}
              activeMepElevation={activeMepElevation}
              activeRoofKind={activeRoofKind}
              activeFoundationKind={activeFoundationKind}
              roomSelectMode={roomSelectMode}
              mepConnectFromId={mepConnectFromId}
              onMepDeviceClick={(item) => handleMepDeviceAutoConnect(item.id)}
              paintConfig={paintConfig}
              selection={selection}
              onSelect={setSelection}
              onCommitPlan={handleCommitPlan}
              onPreviewPlan={handlePreviewPlan}
              onAddFurnitureAt={handleAddFurnitureAt}
              onCancelTool={() => setTool('select')}
            />
          )}

          {(viewMode === '3d' || viewMode === 'walk') && (
            <Viewport3D
              plan={plan}
              mode={viewMode}
              tool={tool}
              gizmoMode={gizmoMode}
              activeLevel={activeLevel}
              showAllLevels={showAllLevels}
              renderStyle={renderStyle}
              activeOpeningKind={activeOpeningKind}
              paintConfig={paintConfig}
              phase={phase}
              selection={selection}
              lighting={lighting}
              wallCut={wallCut}
              envOptions={envOptions}
              activeMepSystem={activeMepSystem}
              activeMepHost={activeMepHost}
              activeMepElevation={activeMepElevation}
              mepConnectFromId={mepConnectFromId}
              onMepDeviceClick={handleMepDeviceAutoConnect}
              onLightingChange={setLighting}
              onWallCutChange={setWallCut}
              onRenderStyleChange={setRenderStyle}
              onEnvOptionsChange={setEnvOptions}
              onGizmoModeChange={setGizmoMode}
              onSelect={setSelection}
              onCommitPlan={handleCommitPlan}
              onPreviewPlan={handlePreviewPlan}
              onAddFurnitureAt={handleAddFurnitureAt}
            />
          )}

          {viewMode === 'svg' && <SvgLayerStudio plan={plan} />}

          {/* Desktop floating restore buttons when side drawers are collapsed */}
          {(viewMode === '2d' || viewMode === '3d') && !leftOpen && (
            <button
              type="button"
              onClick={() => setLeftOpen(true)}
              title="Mở thư viện"
              className="hidden lg:flex absolute top-3 left-3 p-2 rounded-lg border border-[#D8DDE5] bg-white/95 text-[#334155] shadow-sm hover:bg-white"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          {(viewMode === '2d' || viewMode === '3d') && !rightOpen && (
            <button
              type="button"
              onClick={() => setRightOpen(true)}
              title="Mở thuộc tính"
              className="hidden lg:flex absolute top-3 right-3 p-2 rounded-lg border border-[#D8DDE5] bg-white/95 text-[#334155] shadow-sm hover:bg-white"
            >
              <PanelRightOpen className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Right Properties Inspector (overlay on < lg, pinned on lg+) */}
        {rightOpen && (viewMode === '2d' || viewMode === '3d') && (
          <div className="fixed lg:static inset-y-0 top-[88px] right-0 z-30 lg:z-auto h-[calc(100vh-88px)] lg:h-full shadow-xl lg:shadow-none">
            <InspectorPanel
              plan={plan}
              selection={selection}
              onCommitPlan={handleCommitPlan}
              onSelect={setSelection}
              onCloseMobile={() => setRightOpen(false)}
            />
          </div>
        )}
      </main>

      <ProjectsModal
        open={projectsOpen}
        projects={projects}
        activeId={activeId}
        onClose={() => setProjectsOpen(false)}
        onOpenProject={(p) => {
          setPlan(p);
          setActiveId(p.id);
          setHistoryPast([]);
          setHistoryFuture([]);
          setSelection(null);
        }}
        onNewBlank={() => handleLoadTemplate('tpl_blank')}
        onDeleteProject={(id) => {
          setProjects((prev) => {
            const next = prev.filter((p) => p.id !== id);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            if (activeId === id && next[0]) {
              setPlan(next[0]);
              setActiveId(next[0].id);
            }
            return next;
          });
        }}
        onImportJson={(p) => {
          setPlan(p);
          setActiveId(p.id);
          persistPlan(p);
          setViewMode('2d');
        }}
      />
    </div>
  );
}
