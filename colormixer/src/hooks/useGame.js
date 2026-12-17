import { createContext, useContext, useSyncExternalStore } from 'react';

export const GameContext = createContext(null);

/** Returns [state, game]: the current state to render, and the game whose methods change it. */
export function useGame() {
  const game = useContext(GameContext);
  return [useSyncExternalStore(game.subscribe, game.getState), game];
}
