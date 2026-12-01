import { useEffect, useState } from 'react';
import { getFloatingClockController } from './controller';
import type { ClockState } from './types';

const FloatingClockTopicIndicator = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = getFloatingClockController();
    let receivedEvent = false;
    const update = (state: ClockState) => {
      receivedEvent = true;
      if (active) setVisible(state.overlayVisible);
    };

    void controller.getState().then((state) => {
      if (active && !receivedEvent) setVisible(state.overlayVisible);
    }).catch(() => undefined);
    let handles: Array<{ remove: () => void }> = [];
    void Promise.all([
      controller.addListener('stateChanged', update),
      controller.addListener('overlayVisibilityChanged', update),
    ]).then((nextHandles) => {
      if (active) handles = nextHandles;
      else nextHandles.forEach((handle) => { void handle.remove(); });
    });

    return () => {
      active = false;
      handles.forEach((handle) => { void handle.remove(); });
    };
  }, []);

  return visible
    ? <span className="absolute right-3 top-3 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-background" aria-label="Floating Clock active" />
    : null;
};

export default FloatingClockTopicIndicator;
