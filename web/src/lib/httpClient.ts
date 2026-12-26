/**
 * HTTP Client with Axios
 *
 * Features:
 * - Axios-based unified request wrapper
 * - Automatic error interception and toast notifications
 * - Network errors and system errors are intercepted and shown via toast
 * - Only business logic errors are returned to the caller
 * - Automatic 401 token expiration handling
 */

import axios,{ type AxiosInstance, type AxiosError, type AxiosResponse } from 'axios'
import { toast } from 'sonner'

export interface ApiResponse<T = any> {
  success: boolean
  data?: T
  message?: string
  errorKey?: string
  errorParams?: Record<string, string>
  statusCode?: number
  errorData?: Record<string, any>
}

export class ApiError extends Error {
  errorKey?: string
  errorParams?: Record<string, string>
  statusCode?: number
  errorData?: Record<string, any>

  constructor(
    message: string,
    errorKey?: string,
    errorParams?: Record<string, string>,
    statusCode?: number,
    errorData?: Record<string, any>
  ) {
    super(message)
    this.name = 'ApiError'
    this.errorKey = errorKey
    this.errorParams = errorParams
    this.statusCode = statusCode
    this.errorData = errorData
  }
}

export class HttpClient {
  private axiosInstance: AxiosInstance
  private static isHandling401 = false

  constructor() {
    this.axiosInstance = axios.create({
      baseURL: '/',
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    })

    this.setupInterceptors()
  }

  public reset401Flag(): void {
    HttpClient.isHandling401 = false
  }

  private setupInterceptors(): void {
    this.axiosInstance.interceptors.request.use(
      (config) => {
        const token = localStorage.getItem('auth_token')
        if (token) {
          config.headers.Authorization = `Bearer ${token}`
        }
        return config
      },
      (error) => {
        return Promise.reject(error)
      }
    )

    this.axiosInstance.interceptors.response.use(
      (response: AxiosResponse) => {
        return response
      },
      (error: AxiosError) => {
        return this.handleError(error)
      }
    )
  }

  private async handleError(error: AxiosError): Promise<any> {
    const isSilent = Boolean((error.config as any)?.silentError)
    const errorData = error.response?.data as
      | {
          error?: string
          message?: string
          error_key?: string
          error_params?: Record<string, string>
        }
      | undefined
    const serverMessage = errorData?.error || errorData?.message

    if (!error.response) {
      const isTimeout = error.code === 'ECONNABORTED'
      const message = isTimeout
        ? 'Request timed out'
        : error.message || 'Network error'
      if (!isSilent) {
        toast.error(isTimeout ? 'Request timed out' : 'Network error', {
          id: 'network-error',
          description: isTimeout
            ? 'The upstream service took too long to respond'
            : 'Unable to reach the server',
        })
      }
      throw new Error(message)
    }

    const status = error.response?.status ?? 0

    // Handle 401 Unauthorized
    if (status === 401) {
      const sentAuth = error.config?.headers?.Authorization
      if (!sentAuth && !localStorage.getItem('auth_token')) {
        throw new Error('Sign in to continue')
      }
      if (HttpClient.isHandling401) {
        throw new Error('Session expired')
      }

      HttpClient.isHandling401 = true

      localStorage.removeItem('auth_token')
      localStorage.removeItem('auth_user')

      // Notify global listeners
      window.dispatchEvent(new Event('unauthenticated'))

      if (!window.location.pathname.includes('/login')) {
        const returnUrl = window.location.pathname + window.location.search
        if (returnUrl !== '/login' && returnUrl !== '/') {
          sessionStorage.setItem('returnUrl', returnUrl)
        }

        sessionStorage.setItem('from401', 'true')
        window.location.href = '/login'

        return new Promise(() => {})
      }

      throw new Error('Session expired')
    }

    // Handle 403 Forbidden - system error
    if (status === 403) {
      if (!isSilent) {
        toast.error('Permission Denied', {
          id: 'permission-denied',
          description: 'You do not have permission to access this resource',
        })
      }
      throw new Error('Permission denied')
    }

    // Handle 404 Not Found - system error
    if (status === 404) {
      if (!isSilent) {
        toast.error('API Not Found', {
          id: `404-${(error.config as any)?.url || 'unknown'}`,
          description: 'The requested endpoint does not exist (404)',
        })
      }
      throw new Error('API not found')
    }

    // Handle 500+ Server Error - system error
    if (status >= 500) {
      if (serverMessage) {
        return Promise.reject(error)
      }
      if (!isSilent) {
        toast.error('Server Error', {
          id: `server-error`,
          description: 'Please try again later or contact support',
        })
      }
      throw new Error('Server error')
    }

    // 4xx errors (except 401/403/404) are business logic errors
    // Return them to the caller for handling
    return Promise.reject(error)
  }

  async request<T = any>(
    url: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
      data?: any
      params?: any
      headers?: Record<string, string>
      silent?: boolean
      timeout?: number
    } = {}
  ): Promise<ApiResponse<T>> {
    try {
      const response = await this.axiosInstance.request<T>({
        url,
        method: options.method || 'GET',
        data: options.data,
        params: options.params,
        headers: options.headers,
        timeout: options.timeout,
        ...(options.silent && { silentError: true }),
      })

      return {
        success: true,
        data: response.data,
        message: (response.data as any)?.message,
      }
    } catch (error) {
      if (axios.isAxiosError(error) && error.response) {
        const errorData = error.response.data as any
        return {
          success: false,
          message: errorData?.error || errorData?.message || 'Operation failed',
          errorKey: errorData?.error_key,
          errorParams: errorData?.error_params,
          statusCode: error.response.status,
          errorData:
            errorData && typeof errorData === 'object' ? errorData : undefined,
        }
      }

      throw error
    }
  }

  async get<T = any>(
    url: string,
    params?: any,
    headers?: Record<string, string>
  ): Promise<ApiResponse<T>> {
    return this.request<T>(url, { method: 'GET', params, headers })
  }

  async post<T = any>(
    url: string,
    data?: any,
    headers?: Record<string, string>
  ): Promise<ApiResponse<T>> {
    return this.request<T>(url, { method: 'POST', data, headers })
  }

  async put<T = any>(
    url: string,
    data?: any,
    headers?: Record<string, string>
  ): Promise<ApiResponse<T>> {
    return this.request<T>(url, { method: 'PUT', data, headers })
  }

  async delete<T = any>(
    url: string,
    headers?: Record<string, string>
  ): Promise<ApiResponse<T>> {
    return this.request<T>(url, { method: 'DELETE', headers })
  }

  async patch<T = any>(
    url: string,
    data?: any,
    headers?: Record<string, string>
  ): Promise<ApiResponse<T>> {
    return this.request<T>(url, { method: 'PATCH', data, headers })
  }
}

export const httpClient = new HttpClient()

export const reset401Flag = () => httpClient.reset401Flag()