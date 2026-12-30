const TEXT = {
  en: {
    title: 'Cycling Planner', tagline: 'Bike routes in Singapore with parking stops',
    start: 'Start', end: 'End', searchPlaceholder: 'Search a place or address', swap: 'Swap start and end',
    locate: 'Use my location', pick: 'Pick on the map', pickHint: 'Tap the map to set the {which}',
    droppedPin: 'Dropped pin', myLocation: 'My location', cancel: 'Cancel',
    mode: 'Route', modeA: 'Roads allowed', modeB: 'No roads, fastest', modeC: 'No roads, cycling paths first',
    options: 'Ride settings', speed: 'Speed (km/h)', interval: 'Stop every (min)', detour: 'Max detour (m)', break: 'Break (min)',
    departure: 'Departure', now: 'Now', plan: 'Plan route', edit: 'Edit', planning: 'Planning…',
    distance: 'Distance', riding: 'Riding', total: 'Total', eta: 'Arrive',
    surface: 'What you ride on', cycle: 'Cycleway / PCN', foot: 'Footway', service: 'Service road', road: 'Road', steps: 'Steps',
    crossings: '{n} mapped road crossings', stops: 'Parking stops', noStops: 'The ride fits in one interval, so no stop is needed.',
    noParking: 'No parking near the route can be reached in time for a stop.',
    stopMeta: '{type} · {racks} spaces · {shelter} · {detour} m off the direct route', sheltered: 'sheltered', unsheltered: 'not sheltered',
    arriveDepart: 'Arrive {arrive}, leave {depart}', gapLong: 'More than {n} min since the last stop',
    finalLong: 'The last leg takes more than {n} min', leave: 'Leave {time}', arrive: 'Arrive {time}',
    export: 'Export', exportHint: 'In Google My Maps, create a map and import the file. It then appears in the Google Maps app under Saved → Maps.',
    rain: 'Rain forecast on your route', dry: 'No rain forecast on your route', dryPartly: 'No rain forecast, but only part of the ride is covered', period: 'NEA forecast for {start} to {end}',
    outside: 'The forecast only covers {start} to {end}, so there is no rain check for this ride.',
    rainUnavailable: 'Rain check unavailable', noResults: 'No place found', searchFailed: 'Search is unavailable. Pick the place on the map instead.',
    needPlaces: 'Choose a start and an end first.', badSettings: 'Check the highlighted settings.',
    locating: 'Finding your location…', stillLocating: 'Wait for your location, or choose another place.', locationRough: 'This location can be off by about {metres} m. Check the pin on the map.',
    locationUnavailable: 'No location signal. Try again outdoors or near a window, or search instead.',
    locationDenied: 'Location access is off. On iPhone, open Settings → Privacy & Security → Location Services, tap Chrome or Safari Websites, and choose While Using the App. Then reload this page and allow the location. If you opened this page inside another app or from a Home Screen icon, open it in a browser instead.',
    noRoute: 'No route found for this mode. Try another mode, or move the start or end closer to a path.',
    offline: 'The route server cannot be reached. Check your connection and try again.', server: 'The route server returned an error. Try again in a minute.',
    busy: 'The route server is busy. Try again in a moment.',
    parkingFailed: 'Parking data did not load. Reload the page and try again.', parkingInfo: 'Parking data: {source}, last changed on {updated}.', nextUpdate: 'Next scheduled update: {day}, {time} Singapore time. GitHub runs it once a month and may start late. New or removed racks do not show until then.', history: 'Recent searches', saved: 'Saved routes', savedMeta: '{mode} · {km} km · saved {day}', savedHere: 'Kept in this browser only. Safari may clear it after 7 days without a visit.', save: 'Save route', status: 'Status', statusNew: 'New', statusVerified: 'Verified', notes: 'Notes', notesPlaceholder: 'Anything to remember about this route', deleteSaved: 'Delete', deleteTrip: 'Delete {trip}', confirmDelete: 'Delete the saved route {trip}? This cannot be undone.', deleteFailed: 'Not deleted. This browser blocks storage.', saveFailed: 'Not saved. This browser blocks storage or has no space left. Delete a saved route and try again.', historyMeta: '{mode} · {speedKmh} km/h · stop every {intervalMin} min, {breakMin} min break · detour up to {maxDetourM} m', fullscreen: 'Full screen map', exitFullscreen: 'Exit full screen', hours: '{h} h {m} min', minutes: '{m} min', language: '中文',
  },
  zh: {
    title: '骑行路线规划', tagline: '新加坡骑行路线与沿途停车点',
    start: '起点', end: '终点', searchPlaceholder: '搜索地点或地址', swap: '交换起点和终点',
    locate: '使用当前位置', pick: '在地图上选点', pickHint: '点击地图设置{which}',
    droppedPin: '地图选点', myLocation: '当前位置', cancel: '取消',
    mode: '路线', modeA: '允许走马路', modeB: '不走马路，最快', modeC: '不走马路，骑行道优先',
    options: '骑行设置', speed: '速度（公里/小时）', interval: '停车间隔（分钟）', detour: '最大绕行（米）', break: '每次休息（分钟）',
    departure: '出发时间', now: '现在', plan: '规划路线', edit: '修改', planning: '规划中…',
    distance: '距离', riding: '骑行', total: '总时间', eta: '到达',
    surface: '路面构成', cycle: '骑行道 / PCN', foot: '人行道', service: '内部道路', road: '马路', steps: '楼梯',
    crossings: '{n} 处已标注的过街', stops: '停车点', noStops: '全程不超过一个间隔，无需停车。',
    noParking: '路线附近没有能按间隔骑到的停车点。',
    stopMeta: '{type} · {racks} 个车位 · {shelter} · 距直达路线 {detour} 米', sheltered: '有遮盖', unsheltered: '无遮盖',
    arriveDepart: '{arrive} 到，{depart} 走', gapLong: '距上一站超过 {n} 分钟',
    finalLong: '最后一段超过 {n} 分钟', leave: '{time} 出发', arrive: '{time} 到达',
    export: '导出', exportHint: '在 Google My Maps 中新建地图并导入文件，之后可在 Google 地图应用的“已保存 → 地图”中查看。',
    rain: '路线上预报有雨', dry: '路线上预报无雨', dryPartly: '预报无雨，但只覆盖部分行程', period: 'NEA 预报时段 {start} 至 {end}',
    outside: '预报只覆盖 {start} 至 {end}，无法检查本次骑行的降雨。',
    rainUnavailable: '暂时无法检查降雨', noResults: '没有找到地点', searchFailed: '搜索暂不可用，请在地图上选点。',
    needPlaces: '请先选择起点和终点。', badSettings: '请检查标红的设置。',
    locating: '正在获取当前位置…', stillLocating: '请等待定位完成，或改选其他地点。', locationRough: '定位误差约 {metres} 米，请在地图上核对。',
    locationUnavailable: '收不到定位信号。请到室外或窗边重试，或改用搜索。',
    locationDenied: '定位未获允许。iPhone 请打开“设置 → 隐私与安全性 → 定位服务”，点 Chrome 或“Safari 网站”，选“使用 App 期间”，再刷新本页并允许定位。如果是在其他应用里或从主屏幕图标打开的，请改用浏览器打开。',
    noRoute: '此模式下没有找到路线。请换一种模式，或把起点、终点移近道路。',
    offline: '无法连接路线服务器。请检查网络后重试。', server: '路线服务器返回错误，请稍后再试。',
    busy: '路线服务器繁忙，请稍后再试。',
    parkingFailed: '停车点数据加载失败，请刷新页面重试。', parkingInfo: '停车点数据：{source}，最近变更于 {updated}。', nextUpdate: '下次计划更新：新加坡时间 {day} {time}。更新由 GitHub 每月运行一次，可能延后开始；在此之前，新增或拆除的停车点不会显示。', history: '最近搜索', saved: '已保存的路线', savedMeta: '{mode} · {km} 公里 · 保存于 {day}', savedHere: '只保存在此浏览器中。Safari 可能在 7 天未访问后清除。', save: '保存路线', status: '状态', statusNew: '新路线', statusVerified: '已验证', notes: '备注', notesPlaceholder: '记下这条路线需要注意的事', deleteSaved: '删除', deleteTrip: '删除 {trip}', confirmDelete: '删除已保存的路线 {trip}？删除后无法恢复。', deleteFailed: '未能删除。浏览器禁止了存储。', saveFailed: '未能保存。浏览器禁止了存储，或空间已满。请删除一条已保存的路线后重试。', historyMeta: '{mode} · {speedKmh} km/h · 每 {intervalMin} 分钟停车，休息 {breakMin} 分钟 · 绕行最多 {maxDetourM} 米', fullscreen: '全屏地图', exitFullscreen: '退出全屏', hours: '{h} 小时 {m} 分', minutes: '{m} 分钟', language: 'EN',
  },
};

const RAIN_ZH = {
  'Light Rain': '小雨', 'Moderate Rain': '中雨', 'Heavy Rain': '大雨',
  'Light Showers': '小阵雨', 'Passing Showers': '短暂阵雨', Showers: '阵雨', 'Heavy Showers': '强阵雨',
  'Thundery Showers': '雷阵雨', 'Heavy Thundery Showers': '强雷阵雨', 'Heavy Thundery Showers with Gusty Winds': '强雷阵雨伴阵风',
};

function rackType(language, type) {
  if (type === 'Yellow Box') return language === 'zh' ? '黄色停车框' : type;
  const owner = type.replace(/_?RACKS$/i, '');
  return `${owner} ${language === 'zh' ? '停车架' : 'racks'}`.trim();
}

export function translator(language) {
  const text = (key, values = {}) => TEXT[language][key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
  return Object.assign(text, {
    rackType: (type) => rackType(language, type),
    forecast: (forecast) => (language === 'zh' && RAIN_ZH[forecast]) || forecast,
  });
}
