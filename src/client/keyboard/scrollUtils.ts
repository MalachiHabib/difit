import { NAVIGATION_SELECTORS } from './selectors';

import { SCROLL_CONSTANTS } from './types';

export function createScrollToElement() {
  return (elementId: string): void => {
    const element = document.getElementById(elementId);
    if (!element) return;

    const scrollContainer = document.querySelector(
      NAVIGATION_SELECTORS.SCROLL_CONTAINER,
    ) as HTMLElement | null;
    if (!scrollContainer) {
      throw new Error(`Scrollable container (${NAVIGATION_SELECTORS.SCROLL_CONTAINER}) not found`);
    }

    const rect = element.getBoundingClientRect();
    const containerRect = scrollContainer.getBoundingClientRect();
    const viewportHeight = scrollContainer.clientHeight;
    const scrollTop = scrollContainer.scrollTop;

    const visibleTop = Math.max(containerRect.top, 0);
    const visibleBottom = Math.min(containerRect.bottom, window.innerHeight);
    const isVisible = rect.top >= visibleTop && rect.bottom <= visibleBottom;

    if (!isVisible) {
      const offsetTop = calculateOffsetTop(element, scrollContainer);
      const targetScrollTop = offsetTop - viewportHeight * SCROLL_CONSTANTS.VIEWPORT_OFFSET_RATIO;
      scrollContainer.scrollTop = Math.max(0, targetScrollTop);
      return;
    }

    const isBottomHidden = rect.bottom > Math.min(containerRect.bottom, window.innerHeight);
    const elementPosInContainer = element.offsetTop - scrollContainer.offsetTop;
    const targetScrollTop =
      elementPosInContainer - viewportHeight * SCROLL_CONSTANTS.VIEWPORT_OFFSET_RATIO;
    const wouldScrollDown = targetScrollTop > scrollTop;

    if (isBottomHidden && wouldScrollDown) {
      scrollContainer.scrollTop = Math.max(0, targetScrollTop);
    }
  };
}

function calculateOffsetTop(element: HTMLElement, container: HTMLElement): number {
  let currentElement: HTMLElement | null = element;
  let offsetTop = 0;

  while (currentElement && currentElement !== container && currentElement.offsetParent) {
    offsetTop += currentElement.offsetTop;
    currentElement = currentElement.offsetParent as HTMLElement;
  }

  if (currentElement && currentElement !== container) {
    offsetTop += currentElement.offsetTop;
  }

  return offsetTop;
}
