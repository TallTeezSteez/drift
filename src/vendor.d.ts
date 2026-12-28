declare module "mammoth/mammoth.browser" {
  export function convertToHtml(input: { arrayBuffer: ArrayBuffer }, options?: { styleMap?: string[]; transformDocument?: (doc: any) => any }): Promise<{ value: string }>;
  export const transforms: { paragraph(f: (p: any) => any): (doc: any) => any; run(f: (r: any) => any): (doc: any) => any };
}
