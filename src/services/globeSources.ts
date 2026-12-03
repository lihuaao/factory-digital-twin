import {
  ArcGisMapServerImageryProvider,
  ArcGISTiledElevationTerrainProvider,
  CesiumTerrainProvider,
  IonResource,
  Resource,
} from 'cesium'

export type SourceState = 'loading' | 'ready' | 'fallback'
export interface GlobeStatus {
  imagery: SourceState
  terrain: SourceState
  imageryDetail?: string
  terrainDetail?: string
  pendingTiles?: number
}

// 影像与地形服务边界。公开服务不可用时由场景回退；不使用 Cesium 内置演示令牌。
export const globeSources = {
  imagery:
    import.meta.env.VITE_GLOBE_IMAGERY_URL ||
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer',
  terrain:
    import.meta.env.VITE_GLOBE_TERRAIN_URL ||
    'https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer',
}

export function loadImagery() {
  return ArcGisMapServerImageryProvider.fromUrl(new Resource({ url: globeSources.imagery }), {
    enablePickFeatures: false,
  })
}

export async function loadTerrain() {
  const token = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim()
  if (token) {
    const resource = await IonResource.fromAssetId(1, { accessToken: token })
    return CesiumTerrainProvider.fromUrl(resource)
  }
  return ArcGISTiledElevationTerrainProvider.fromUrl(new Resource({ url: globeSources.terrain }))
}

export function withSourceTimeout<T>(promise: Promise<T>, milliseconds = 12000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('地图服务响应超时')), milliseconds)
    promise.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}
