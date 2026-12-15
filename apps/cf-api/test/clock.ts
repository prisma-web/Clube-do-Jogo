const realNow = Date.now.bind(Date);
let offset = 0;

Date.now = () => realNow() + offset;

export const setClockOffset = (ms: number) => {
  offset = ms;
};
