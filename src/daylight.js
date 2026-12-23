const PAINT_SPEED = 9; // kuinka nopeasti auton valaistus seuraa varjoa (1/s)
const EYE_SPEED = 2.2; // kuinka nopeasti silmä tottuu tunnelin hämärään ja takaisin (1/s)
const TUNNEL_EXPOSURE = 1.5;

/**
 * Auto varjoissa ja tunnelissa: maali tummuu puun varjossa, ja hämärässä kuva kirkastuu vähitellen. Tunnelista
 * tultaessa maisema on siksi hetken häikäisevän kirkas. setPaint saa maalin kirkkauden ja setExposure kuvan valotuksen.
 */
export function createDaylight(setPaint, setExposure) {
  let paint = 1;
  let exposure = 1;
  return {
    /** place: { shade, roof } (0…1) auton kohdalla. dt = Infinity siirtyy suoraan lopputulokseen. */
    update({ shade, roof }, dt) {
      const follow = (value, target, speed) => target + (value - target) * Math.exp(-speed * dt);
      paint = follow(paint, (1 - 0.4 * shade) * (1 - 0.55 * roof), PAINT_SPEED);
      exposure = follow(exposure, 1 + (TUNNEL_EXPOSURE - 1) * roof, EYE_SPEED);
      setPaint(paint);
      setExposure(exposure);
    },
  };
}
