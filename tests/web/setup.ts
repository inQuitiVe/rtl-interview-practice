// jsdom has no layout, so it does not implement scrolling. As in current Chrome, the call returns a promise.
Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as () => void;
