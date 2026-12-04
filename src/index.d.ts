export interface FitVideoOptions {
  maxBytes: number
  signal?: AbortSignal
  timeoutMs?: number
}

export interface FitVideoResult {
  outputPath: string
  inputBytes: number
  outputBytes: number
  maxBytes: number
}

export function fitVideo(inputPath: string, outputPath: string, options: FitVideoOptions): Promise<FitVideoResult>
