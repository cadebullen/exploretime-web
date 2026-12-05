// Stand-in for React in library tests; hooks are never called.
export const useState = (v) => [typeof v === "function" ? v() : v, () => {}];
export const useEffect = () => {};
export const useMemo = (f) => f();
export const useRef = (v) => ({ current: v });
export const useCallback = (f) => f;
export default { useState, useEffect, useMemo, useRef, useCallback };
