import axios, {
  InternalAxiosRequestConfig,
  AxiosResponse,
  AxiosInstance,
} from "axios";

class AuthService {
  private static instance: AuthService;
  private isRefreshing: boolean = false;
  private isAuthenticated: boolean = true;

  // Add request queue for failed requests that need retry after token refresh
  private failedRequestsQueue: Array<{
    resolve: (value: any) => void;
    reject: (error: any) => void;
    config: InternalAxiosRequestConfig;
  }> = [];

  private constructor() {}

  public static getInstance(): AuthService {
    if (!AuthService.instance) {
      AuthService.instance = new AuthService();
    }
    return AuthService.instance;
  }

  private getAuthToken(): string {
    return "1234567890";
  }

  public getAuthHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.getAuthToken()}`,
    };
  }

  public async refreshToken(): Promise<void> {
    if (this.isRefreshing) {
      return;
    }
    this.isRefreshing = true;

    try {
      // Simulate token refresh
      await new Promise((resolve) => setTimeout(resolve, 500));
      this.isAuthenticated = true;
      console.log("✅ Token refreshed successfully");

      // Process all failed requests
      await this.processFailedQueue();
    } catch (error) {
      console.error("❌ Token refresh failed:", error);
      this.isAuthenticated = false;
      this.rejectFailedQueue(error);
    } finally {
      this.isRefreshing = false;
    }
  }

  // Process all failed requests after successful token refresh
  private async processFailedQueue(): Promise<void> {
    console.log(
      `🔄 Processing ${this.failedRequestsQueue.length} failed requests`
    );

    while (this.failedRequestsQueue.length > 0) {
      const { resolve, reject, config } = this.failedRequestsQueue.shift()!;
      try {
        // Add fresh auth headers to the failed request
        Object.assign(config.headers, this.getAuthHeaders());
        const response = await axios(config);
        resolve(response);
      } catch (error) {
        reject(error);
      }
    }
  }

  // Reject all failed requests when refresh fails
  private rejectFailedQueue(error: any): void {
    console.log(
      `❌ Rejecting ${this.failedRequestsQueue.length} failed requests`
    );

    while (this.failedRequestsQueue.length > 0) {
      const { reject } = this.failedRequestsQueue.shift()!;
      reject(error);
    }
  }

  public getAxiosRequestInterceptor(): {
    beforeSend: (
      config: InternalAxiosRequestConfig
    ) => InternalAxiosRequestConfig;
    onError: (error: any) => Promise<never>;
    options: { synchronous: boolean };
  } {
    return {
      beforeSend: (config: InternalAxiosRequestConfig) => {
        if (!this.isAuthenticated) {
          throw new Error("Unauthorized");
        }

        Object.assign(config.headers, this.getAuthHeaders());
        console.log("🚀 Request sent:", {
          method: config.method?.toUpperCase(),
          url: config.url,
          baseURL: config.baseURL,
        });
        return config;
      },
      onError: (error: any) => {
        console.error("❌ Request error:", error);
        return Promise.reject(error);
      },
      options: { synchronous: false },
    };
  }

  public getAxiosResponseInterceptor(): {
    onFulfilled: (response: AxiosResponse) => AxiosResponse;
    onRejected: (error: any) => Promise<AxiosResponse | never>;
  } {
    return {
      onFulfilled: (response: AxiosResponse) => {
        console.log("✅ Response received:", {
          status: response.status,
          statusText: response.statusText,
          url: response.config.url,
          dataLength: JSON.stringify(response.data).length,
        });
        return response;
      },
      onRejected: async (error: any) => {
        console.error("❌ Response error:", {
          status: error.response?.status,
          statusText: error.response?.statusText,
          message: error.message,
        });

        // Handle 403 Unauthorized - token expired
        if (error.response?.status === 403) {
          const originalConfig = { ...error.config };
          delete originalConfig.__isRetryRequest; // Prevent infinite retry loops

          // If already refreshing, queue this failed request
          if (this.isRefreshing) {
            console.log(
              "⏳ Token refresh in progress, queueing failed request:",
              error.config.url
            );
            return new Promise((resolve, reject) => {
              this.failedRequestsQueue.push({
                resolve,
                reject,
                config: originalConfig,
              });
            });
          }

          // Start token refresh process
          try {
            console.log("🔄 403 detected, attempting token refresh...");
            await this.refreshToken();

            // Retry the original request with new token
            console.log("🔄 Retrying original request:", error.config.url);
            Object.assign(originalConfig.headers, this.getAuthHeaders());
            return axios(originalConfig);
          } catch (refreshError) {
            console.error("❌ Token refresh failed, rejecting request");
            return Promise.reject(refreshError);
          }
        }

        return Promise.reject(error);
      },
    };
  }
}

function createAxiosInstance(
  baseURL: string,
  getHeaders: () => Record<string, string>,
  requestInterceptor: {
    beforeSend: (
      config: InternalAxiosRequestConfig
    ) => InternalAxiosRequestConfig;
    onError: (error: any) => Promise<never>;
    options: { synchronous: boolean };
  },
  responseInterceptor: {
    onFulfilled: (response: AxiosResponse) => AxiosResponse;
    onRejected: (error: any) => Promise<AxiosResponse | never>;
  }
): AxiosInstance {
  const instance = axios.create({
    baseURL,
    headers: getHeaders(),
  });

  instance.interceptors.request.use(
    requestInterceptor.beforeSend,
    requestInterceptor.onError,
    requestInterceptor.options
  );
  instance.interceptors.response.use(
    responseInterceptor.onFulfilled,
    responseInterceptor.onRejected
  );

  return instance;
}

async function main() {
  const authService = AuthService.getInstance();
  const axiosInstance = createAxiosInstance(
    "https://jsonplaceholder.typicode.com",
    () => authService.getAuthHeaders(),
    authService.getAxiosRequestInterceptor(),
    authService.getAxiosResponseInterceptor()
  );

  const response = await axiosInstance.get("/posts/1");
  console.log(response.data);
}

main();
// Export for testing
export { AuthService };
