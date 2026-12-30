const PRECISE = { enableHighAccuracy: true, timeout: 10000 };
const COARSE = { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 };
const PERMISSION_DENIED = 1;
const ROUGH_FROM_M = 100;

const ask = (geolocation, options) => new Promise((resolve, reject) => {
  geolocation.getCurrentPosition(({ coords }) => resolve(coords), reject, options);
});

export async function findPosition(geolocation) {
  if (!geolocation) return { status: 'unavailable' };
  try {
    const { latitude, longitude, accuracy } = await ask(geolocation, PRECISE).catch((error) => {
      if (error.code === PERMISSION_DENIED) throw error;
      return ask(geolocation, COARSE);
    });
    return { status: 'found', lat: latitude, lon: longitude, roughM: accuracy > ROUGH_FROM_M ? Math.round(accuracy) : null };
  } catch (error) {
    return { status: error.code === PERMISSION_DENIED ? 'denied' : 'unavailable' };
  }
}
