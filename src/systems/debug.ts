/** Отладка только в dev-сборке и только с ?debug=1. В релизе всегда false. */
export const DEBUG: boolean =
  import.meta.env.DEV &&
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('debug') === '1';
