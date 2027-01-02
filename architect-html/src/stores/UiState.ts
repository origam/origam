/*
Copyright 2005 - 2026 Advantage Solutions, s. r. o. 

This file is part of ORIGAM (http://www.origam.org).

ORIGAM is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

ORIGAM is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with ORIGAM. If not, see <http://www.gnu.org/licenses/>.
*/

import { action, computed, observable } from 'mobx';

enum EStorageKeys {
  TREE_EXPANDED_NODES = 'treeExpandedNodes',
  TREE_EXPANSION_STATE = 'treeExpansionState',
  SETTINGS = 'settings',
  DEPLOYMENT_SCRIPTS_GENERATOR_STATE = 'deploymentScriptsGeneratorState',
  SIDEBAR_WIDTH = 'sidebarWidth',
  AI_PANEL_WIDTH = 'aiPanelWidth',
  AI_PANEL_VISIBLE = 'aiPanelVisible',
  DESIGNER_TOOLBOX_WIDTH = 'designerToolboxWidth',
  PROPERTY_SECTION_COLLAPSED = 'propertySectionCollapsed',
  MODEL_CHECK_STATE = 'modelCheckState',
}

type TPropertySectionCollapsed = { [category: string]: boolean };

function isCollapsedByDefault(category: string): boolean {
  return category === 'Info';
}

export const SIDEBAR_MIN_WIDTH = 250;
export const SIDEBAR_MAX_WIDTH = 1200;
const SIDEBAR_DEFAULT_WIDTH = 400;

export const AI_PANEL_MIN_WIDTH = 300;
export const AI_PANEL_MAX_WIDTH = 800;
const AI_PANEL_DEFAULT_WIDTH = 380;

const DESIGNER_TOOLBOX_MIN_WIDTH = 200;
const DESIGNER_TOOLBOX_MAX_WIDTH = 800;
const DESIGNER_TOOLBOX_DEFAULT_WIDTH = 292;

type TSettings = {
  isVimEnabled: boolean;
};

const defaultSettings: TSettings = {
  isVimEnabled: false,
};

export interface IDsGeneratorPersistedState {
  isOpen: boolean;
  selectedPlatform: string | null;
}

const defaultDsGeneratorState: IDsGeneratorPersistedState = {
  isOpen: false,
  selectedPlatform: null,
};

export interface IModelCheckPersistedState {
  isOpen: boolean;
}

const defaultModelCheckState: IModelCheckPersistedState = {
  isOpen: false,
};

const STORAGE_DEFAULTS = {
  [EStorageKeys.TREE_EXPANDED_NODES]: [] as string[],
  [EStorageKeys.SETTINGS]: defaultSettings,
  [EStorageKeys.DEPLOYMENT_SCRIPTS_GENERATOR_STATE]: defaultDsGeneratorState,
  [EStorageKeys.SIDEBAR_WIDTH]: SIDEBAR_DEFAULT_WIDTH,
  [EStorageKeys.PROPERTY_SECTION_COLLAPSED]: {} as TPropertySectionCollapsed,
  [EStorageKeys.MODEL_CHECK_STATE]: defaultModelCheckState,
} as const;

function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return SIDEBAR_DEFAULT_WIDTH;
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, value));
}

function clampAiPanelWidth(value: number): number {
  if (!Number.isFinite(value)) return AI_PANEL_DEFAULT_WIDTH;
  return Math.min(AI_PANEL_MAX_WIDTH, Math.max(AI_PANEL_MIN_WIDTH, value));
}

function clampDesignerToolboxWidth(value: number): number {
  if (!Number.isFinite(value)) return DESIGNER_TOOLBOX_DEFAULT_WIDTH;
  return Math.min(DESIGNER_TOOLBOX_MAX_WIDTH, Math.max(DESIGNER_TOOLBOX_MIN_WIDTH, value));
}

export class UIState {
  private treePackageId: string | null = null;
  private expandedNodesByPackage: Record<string, string[]> = {};
  private hasLegacyExpansion = true;
  @observable accessor expandedNodes: string[] = [];
  @observable accessor settings: TSettings = { ...defaultSettings };
  @observable accessor dsGeneratorState: IDsGeneratorPersistedState = {
    ...defaultDsGeneratorState,
  };
  @observable accessor sidebarWidth: number = SIDEBAR_DEFAULT_WIDTH;
  @observable accessor aiPanelWidth: number = AI_PANEL_DEFAULT_WIDTH;
  @observable accessor aiPanelVisible: boolean = true;
  @observable accessor designerToolboxWidth: number = DESIGNER_TOOLBOX_DEFAULT_WIDTH;
  @observable accessor propertySectionCollapsed: TPropertySectionCollapsed = {};
  @observable accessor modelCheckState: IModelCheckPersistedState = {
    ...defaultModelCheckState,
  };

  constructor() {
    this.expandedNodes = this.loadStateFromLocalStorage(EStorageKeys.TREE_EXPANDED_NODES);
    this.loadTreeExpansionState();

    const loadedSettings = this.loadStateFromLocalStorage(EStorageKeys.SETTINGS);
    this.settings.isVimEnabled = loadedSettings.isVimEnabled;

    const loadedDsGeneratorState = this.loadStateFromLocalStorage(
      EStorageKeys.DEPLOYMENT_SCRIPTS_GENERATOR_STATE,
    );
    this.dsGeneratorState = {
      isOpen: loadedDsGeneratorState.isOpen ?? defaultDsGeneratorState.isOpen,
      selectedPlatform:
        loadedDsGeneratorState.selectedPlatform ?? defaultDsGeneratorState.selectedPlatform,
    };

    const rawSidebarWidth = localStorage.getItem(EStorageKeys.SIDEBAR_WIDTH);
    if (rawSidebarWidth !== null) {
      const parsed = Number.parseFloat(rawSidebarWidth);
      this.sidebarWidth = clampSidebarWidth(parsed);
    }

    const rawAiPanelWidth = localStorage.getItem(EStorageKeys.AI_PANEL_WIDTH);
    if (rawAiPanelWidth !== null) {
      this.aiPanelWidth = clampAiPanelWidth(Number.parseFloat(rawAiPanelWidth));
    }

    const rawAiPanelVisible = localStorage.getItem(EStorageKeys.AI_PANEL_VISIBLE);
    if (rawAiPanelVisible !== null) {
      this.aiPanelVisible = rawAiPanelVisible === 'true';
    }

    const rawDesignerToolboxWidth = localStorage.getItem(EStorageKeys.DESIGNER_TOOLBOX_WIDTH);
    if (rawDesignerToolboxWidth !== null) {
      this.designerToolboxWidth = clampDesignerToolboxWidth(
        Number.parseFloat(rawDesignerToolboxWidth),
      );
    }

    this.propertySectionCollapsed = this.loadStateFromLocalStorage(
      EStorageKeys.PROPERTY_SECTION_COLLAPSED,
    );

    const loadedModelCheckState = this.loadStateFromLocalStorage(EStorageKeys.MODEL_CHECK_STATE);
    this.modelCheckState = { ...defaultModelCheckState, ...loadedModelCheckState };
  }

  isPropertySectionCollapsed(category: string): boolean {
    return this.propertySectionCollapsed[category] ?? isCollapsedByDefault(category);
  }

  @action
  togglePropertySectionCollapsed(category: string) {
    const next = !this.isPropertySectionCollapsed(category);
    this.propertySectionCollapsed = { ...this.propertySectionCollapsed, [category]: next };
    localStorage.setItem(
      EStorageKeys.PROPERTY_SECTION_COLLAPSED,
      JSON.stringify(this.propertySectionCollapsed),
    );
  }

  @action
  setSidebarWidth(width: number) {
    const clamped = clampSidebarWidth(width);
    this.sidebarWidth = clamped;
    localStorage.setItem(EStorageKeys.SIDEBAR_WIDTH, String(clamped));
  }

  @action
  setAiPanelWidth(width: number) {
    const clamped = clampAiPanelWidth(width);
    this.aiPanelWidth = clamped;
    localStorage.setItem(EStorageKeys.AI_PANEL_WIDTH, String(clamped));
  }

  @action
  setDesignerToolboxWidth(width: number) {
    const clamped = clampDesignerToolboxWidth(width);
    this.designerToolboxWidth = clamped;
    localStorage.setItem(EStorageKeys.DESIGNER_TOOLBOX_WIDTH, String(clamped));
  }

  @action
  toggleAiPanel() {
    this.aiPanelVisible = !this.aiPanelVisible;
    localStorage.setItem(EStorageKeys.AI_PANEL_VISIBLE, String(this.aiPanelVisible));
  }

  setExpanded(nodeId: string, expanded: boolean) {
    if (this.isExpanded(nodeId) === expanded) {
      return;
    }
    if (expanded) {
      this.expandedNodes = [...this.expandedNodes, nodeId];
    } else {
      this.expandedNodes = this.expandedNodes.filter(x => x !== nodeId);
    }
    this.persistExpandedNodes();
  }

  @action
  selectTreePackage(packageId: string | undefined) {
    const nextPackageId = packageId ?? null;
    if (this.treePackageId === nextPackageId) {
      return;
    }
    if (this.treePackageId) {
      this.expandedNodesByPackage[this.treePackageId] = this.expandedNodes.slice();
    }
    const previous = this.expandedNodes;
    const saved = nextPackageId ? this.expandedNodesByPackage[nextPackageId] : undefined;
    this.expandedNodes = saved?.slice() ?? (this.hasLegacyExpansion ? previous : []);
    this.treePackageId = nextPackageId;
    this.hasLegacyExpansion = false;
    const changed =
      previous.length !== this.expandedNodes.length ||
      previous.some((id, index) => id !== this.expandedNodes[index]);
    this.persistExpandedNodes(changed);
  }

  @action
  collapseNodes(nodeIds: ReadonlySet<string>) {
    const remaining = this.expandedNodes.filter(id => !nodeIds.has(id));
    if (remaining.length === this.expandedNodes.length) {
      return;
    }
    this.expandedNodes = remaining;
    this.persistExpandedNodes();
  }

  private persistExpandedNodes(writeLegacy = true) {
    if (writeLegacy) {
      localStorage.setItem(EStorageKeys.TREE_EXPANDED_NODES, JSON.stringify(this.expandedNodes));
    }
    if (this.treePackageId) {
      this.expandedNodesByPackage[this.treePackageId] = this.expandedNodes.slice();
    }
    if (!this.hasLegacyExpansion) {
      localStorage.setItem(
        EStorageKeys.TREE_EXPANSION_STATE,
        JSON.stringify({
          version: 1,
          activePackageId: this.treePackageId,
          packages: this.expandedNodesByPackage,
        }),
      );
    }
  }

  private loadTreeExpansionState() {
    try {
      const state = JSON.parse(localStorage.getItem(EStorageKeys.TREE_EXPANSION_STATE) ?? 'null');
      if (
        state?.version !== 1 ||
        !state.packages ||
        typeof state.packages !== 'object' ||
        Array.isArray(state.packages)
      ) {
        return;
      }
      for (const [packageId, ids] of Object.entries(state.packages)) {
        if (Array.isArray(ids) && ids.every(id => typeof id === 'string')) {
          this.expandedNodesByPackage[packageId] = ids;
        }
      }
      this.hasLegacyExpansion = false;
      this.treePackageId = typeof state.activePackageId === 'string' ? state.activePackageId : null;
      this.expandedNodes = this.expandedNodesByPackage[this.treePackageId ?? '']?.slice() ?? [];
    } catch {
      // Older installations can still restore the legacy expansion array.
    }
  }

  isExpanded(nodeId: string) {
    return this.expandedNodeIds.has(nodeId);
  }

  @computed({ keepAlive: true })
  get expandedNodeIds(): ReadonlySet<string> {
    return new Set(this.expandedNodes);
  }

  loadStateFromLocalStorage<K extends keyof typeof STORAGE_DEFAULTS>(
    key: K,
  ): (typeof STORAGE_DEFAULTS)[K] {
    const def = STORAGE_DEFAULTS[key];
    const fallback = () => structuredClone(def) as (typeof STORAGE_DEFAULTS)[K];
    try {
      const serializedState = localStorage.getItem(key);
      if (!serializedState) return fallback();

      const parsedState = JSON.parse(serializedState);

      if (Array.isArray(def)) {
        return (
          Array.isArray(parsedState) ? parsedState : fallback()
        ) as (typeof STORAGE_DEFAULTS)[K];
      }
      return (
        typeof parsedState === 'object' && parsedState !== null ? parsedState : fallback()
      ) as (typeof STORAGE_DEFAULTS)[K];
    } catch (err) {
      console.error('Error loading state from local storage:', err);
      return fallback();
    }
  }

  clearExpandedNodes() {
    this.expandedNodes = [];
    this.persistExpandedNodes();
  }

  @action
  toggleVimEnabled() {
    this.settings.isVimEnabled = !this.settings.isVimEnabled;
    localStorage.setItem(EStorageKeys.SETTINGS, JSON.stringify(this.settings));
  }

  getDsGeneratorState(): IDsGeneratorPersistedState {
    return { ...this.dsGeneratorState };
  }

  @action
  setDsGeneratorState(partial: Partial<IDsGeneratorPersistedState>) {
    this.dsGeneratorState = { ...this.dsGeneratorState, ...partial };
    localStorage.setItem(
      EStorageKeys.DEPLOYMENT_SCRIPTS_GENERATOR_STATE,
      JSON.stringify(this.dsGeneratorState),
    );
  }

  @action
  setModelCheckOpen(isOpen: boolean) {
    this.modelCheckState = { ...this.modelCheckState, isOpen };
    localStorage.setItem(EStorageKeys.MODEL_CHECK_STATE, JSON.stringify(this.modelCheckState));
  }
}
