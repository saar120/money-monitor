let context: CanvasRenderingContext2D | null | undefined;

/** Width of a line of text in px, for deciding what fits before it is drawn. */
export function textWidth(text: string, weight: number, size: number): number {
  if (context === undefined) {
    context =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (!context) return Math.ceil(text.length * size * 0.56);
  context.font = `${weight} ${size}px system-ui, sans-serif`;
  return Math.ceil(context.measureText(text).width);
}
