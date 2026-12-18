export type LocaleCode = "en" | "zh-CN" | "ja";

export type ScriptType = "latin" | "cjk";

export interface LocaleMeta {
  code: LocaleCode;
  htmlLang: string;
  nativeLabel: string;
  shortLabel: string;
  script: ScriptType;
  fontStack: string;
  matchPrefixes: string[];
}

export interface UiMessages {
  // Page titles
  "page.title.main": string;
  "page.title.compare": string;

  // Loader & HUD
  "loader.text": string;
  "hud.title": string;
  "hud.subtitle": string;
  "lang.switcherLabel": string;

  // Sidebar & Categories
  "panel.title": string;
  "panel.closeLabel": string;
  "panel.closeTitle": string;
  "panel.mobileList": string;
  "panel.mobileListTitle": string;
  "panel.categoriesAria": string;
  "cat.all": string;
  "cat.allTitle": string;
  "cat.ancient": string;
  "cat.ancientTitle": string;
  "cat.megastructure": string;
  "cat.megastructureTitle": string;
  "cat.skyline": string;
  "cat.skylineTitle": string;
  "cat.infrastructure": string;
  "cat.infrastructureTitle": string;
  "cat.scifi": string;
  "cat.scifiTitle": string;
  "cat.full.ancient": string;
  "cat.full.megastructure": string;
  "cat.full.skyline": string;
  "cat.full.infrastructure": string;
  "cat.full.scifi": string;
  "cat.full.fallback": string;

  // Sidebar actions & hint
  "action.tour": string;
  "action.touring": string;
  "action.space": string;
  "action.compare": string;
  "action.compareTitle": string;
  "panel.hint": string;

  // Compass
  "compass.title": string;

  // Detail Panel
  "detail.expand": string;
  "detail.expandTitle": string;
  "detail.collapse": string;
  "detail.collapseTitle": string;
  "detail.close": string;
  "detail.closeTitle": string;
  "detail.sheetHint": string;
  "detail.inspectionTitle": string;
  "detail.wireframe": string;
  "detail.wireframeOn": string;
  "detail.nightMode": string;
  "detail.nightModeOn": string;
  "detail.photoAria": string;
  "detail.photoHeadingLeft": string;
  "detail.photoHeadingRight": string;
  "detail.photoError": string;
  "detail.photoAlt": string;

  // Hotspot Card
  "hotspot.layerAria": string;
  "hotspot.close": string;
  "hotspot.factLabel": string;
  "hotspot.return": string;
  "hotspot.cat.wonder": string;
  "hotspot.cat.engineering": string;
  "hotspot.cat.history": string;
  "hotspot.cat.secret": string;
  "hotspot.cat.archaeology": string;
  "hotspot.cat.military": string;

  // Solar & Orbit Dock
  "dock.aria": string;
  "dock.realtime": string;
  "dock.realtimeTitle": string;
  "dock.dawn": string;
  "dock.dawnTitle": string;
  "dock.noon": string;
  "dock.noonTitle": string;
  "dock.golden": string;
  "dock.goldenTitle": string;
  "dock.night": string;
  "dock.nightTitle": string;
  "dock.sliderTitle": string;
  "dock.mobileTimeTitle": string;
  "dock.timelapsePlay": string;
  "dock.timelapsePause": string;
  "dock.timelapseTitle": string;
  "dock.timeLiveTag": string;
  "dock.phaseDawn": string;
  "dock.phaseDusk": string;
  "dock.phaseNight": string;
  "dock.orbitStart": string;
  "dock.orbitStop": string;
  "dock.orbitTitle": string;
  "dock.cameraAria": string;
  "dock.camGolden": string;
  "dock.camGoldenTitle": string;
  "dock.camTop": string;
  "dock.camTopTitle": string;
  "dock.camEye": string;
  "dock.camEyeTitle": string;
  "dock.camReset": string;
  "dock.camResetTitle": string;
  "dock.postcard": string;
  "dock.postcardTitle": string;
  "dock.zen": string;
  "dock.zenTitle": string;

  // Status & Toast & Errors
  "status.init": string;
  "status.ready": string;
  "status.loadingMaterials": string;
  "status.flyingTo": string;
  "status.flightInterrupted": string;
  "status.spaceView": string;
  "status.contextLost": string;
  "status.contextRestored": string;
  "status.tourStart": string;
  "status.tourStop": string;
  "status.tourStep": string;
  "status.tourWaiting": string;
  "status.tourEnd": string;
  "status.categorySwitched": string;
  "status.orbitActive": string;
  "status.orbitStarted": string;
  "status.orbitWaitFlight": string;
  "status.orbitSelectFirst": string;
  "status.orbitAligning": string;
  "status.realtimeRestored": string;
  "status.postcardSelectFirst": string;
  "status.postcardGenerated": string;
  "status.postcardFailed": string;
  "toast.zenEntered": string;
  "error.loadFailedTitle": string;
  "error.loadFailedBody": string;

  // Postcard
  "postcard.dialogTitle": string;
  "postcard.close": string;
  "postcard.previewAlt": string;
  "postcard.download": string;
  "postcard.continue": string;
  "postcard.modeWireframe": string;
  "postcard.modeNight": string;
  "postcard.modeDay": string;
  "postcard.filenamePrefix": string;

  // Compare Page
  "compare.brand": string;
  "compare.brandSub": string;
  "compare.back": string;
  "compare.queueTitle": string;
  "compare.loading": string;
  "compare.addSlot": string;
  "compare.removeSlot": string;
  "compare.modelLoading": string;
  "compare.heightBadge": string;
  "compare.metricHeight": string;
  "compare.metricFootprint": string;
  "compare.summary": string;
  "compare.statusAssembling": string;
  "compare.statusReady": string;
  "compare.statusDefault": string;
  "compare.envDawn": string;
  "compare.envDay": string;
  "compare.envDusk": string;
  "compare.envNight": string;
  "compare.anglePerspective": string;
  "compare.angleFront": string;
  "compare.angleTop": string;
  "compare.ruler": string;
  "compare.preset.skylineTitans": string;
  "compare.preset.ancientRuins": string;
  "compare.preset.megastructures": string;
  "compare.preset.greatBridges": string;
  "compare.preset.towersAndIcons": string;
  "compare.rotateTitle": string;
  "compare.rotateDesc": string;
  "compare.panelToggle": string;
  "compare.presetsLabel": string;
  "compare.statusReadyTouch": string;
  "compare.statusDefaultTouch": string;
}

export type UiMessageKey = keyof UiMessages;

export interface WonderLocaleData {
  name?: string;
  place: string;
  completed: string;
  blurb: string;
  specs: Record<string, string>;
}

export interface HotspotLocaleData {
  name?: string;
  summary: string;
  description: string;
  funFact: string;
}
