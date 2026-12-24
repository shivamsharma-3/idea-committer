'use client';
// Do not put custom idea text in the router URL or persistent browser storage.
let nextIdea: string | undefined;
export function stageIdea(value: string) {
  nextIdea = value.trim().slice(0, 500);
}
export function takeIdea() {
  const value = nextIdea;
  nextIdea = undefined;
  return value;
}
