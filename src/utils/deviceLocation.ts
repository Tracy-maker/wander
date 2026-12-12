export interface DeviceLocationError {code: number}
// A transient location error can happen after a refresh while the device wakes.
export function requestDeviceLocation(geolocation: Pick<Geolocation,'getCurrentPosition'> | null | undefined, options: PositionOptions, onSuccess: PositionCallback, onFailure: (error: DeviceLocationError) => void, isActive = () => true) {
  if (!geolocation?.getCurrentPosition) {
    if (isActive()) onFailure({code: 0});
    return;
  }
  const fail = (error: DeviceLocationError) => {
    if (isActive()) onFailure(error);
  };
  const request = (nextOptions: PositionOptions, retry: boolean): void => {
    if (!isActive()) return;
    try {
      geolocation.getCurrentPosition(position => {
        if (isActive()) onSuccess(position);
      }, error => {
        if (!isActive()) return;
        if (retry && (error?.code === 2 || error?.code === 3)) {
          request({...nextOptions, maximumAge: 180_000, timeout: 6_000}, false);
        } else {
          fail(error);
        }
      }, nextOptions);
    } catch {
      fail({code: 0});
    }
  };
  request(options, true);
}
