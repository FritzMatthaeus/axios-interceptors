import axios, { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { AuthService } from "../index";

// Mock axios
jest.mock("axios", () => ({
  __esModule: true,
  default: jest.fn(() => Promise.resolve({ data: {} })),
  create: jest.fn(() => ({
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
  })),
  interceptors: {
    request: { use: jest.fn() },
    response: { use: jest.fn() },
  },
}));

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockAxiosDefault = mockedAxios as unknown as jest.MockedFunction<
  typeof axios
>;
const mockAxiosCreate = mockedAxios.create as jest.MockedFunction<
  typeof axios.create
>;

describe("AuthService", () => {
  let authService: AuthService;
  let consoleLog: jest.SpyInstance;
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    jest.resetAllMocks();

    // Mock console methods to avoid noise in tests
    consoleLog = jest.spyOn(console, "log").mockImplementation(() => {});
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

    // Reset the singleton instance
    (AuthService as any).instance = undefined;
    authService = AuthService.getInstance();

    // Set authenticated state for testing
    (authService as any).isAuthenticated = true;
  });

  afterEach(() => {
    consoleLog?.mockRestore();
    consoleError?.mockRestore();
  });

  describe("Singleton Pattern", () => {
    it("should return the same instance", () => {
      const instance1 = AuthService.getInstance();
      const instance2 = AuthService.getInstance();
      expect(instance1).toBe(instance2);
    });
  });

  describe("Auth Headers", () => {
    it("should return proper auth headers", () => {
      const headers = authService.getAuthHeaders();
      expect(headers).toEqual({
        Authorization: "Bearer 1234567890",
      });
    });
  });

  describe("Request Interceptor", () => {
    it("should add auth headers to request config", () => {
      const interceptor = authService.getAxiosRequestInterceptor();
      const config: InternalAxiosRequestConfig = {
        headers: {},
        method: "GET",
        url: "/test",
      } as InternalAxiosRequestConfig;

      const result = interceptor.beforeSend(config);
      expect(result).toEqual(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer 1234567890",
          }),
        })
      );
    });

    it("should throw error when not authenticated", () => {
      (authService as any).isAuthenticated = false;
      const interceptor = authService.getAxiosRequestInterceptor();
      const config: InternalAxiosRequestConfig = {
        headers: {},
        method: "GET",
        url: "/test",
      } as InternalAxiosRequestConfig;

      expect(() => interceptor.beforeSend(config)).toThrow("Unauthorized");
    });
  });

  describe("Response Interceptor", () => {
    it("should pass through successful responses", () => {
      const interceptor = authService.getAxiosResponseInterceptor();
      const response: AxiosResponse = {
        status: 200,
        statusText: "OK",
        data: { message: "success" },
        headers: {},
        config: { url: "/test" } as InternalAxiosRequestConfig,
      };

      const result = interceptor.onFulfilled(response);
      expect(result).toBe(response);
    });

    it("should handle 403 error and trigger token refresh", async () => {
      const interceptor = authService.getAxiosResponseInterceptor();

      // Mock refreshToken method
      const refreshTokenSpy = jest
        .spyOn(authService, "refreshToken")
        .mockResolvedValue(undefined);

      // Mock axios to return success on retry
      mockAxiosDefault.mockResolvedValueOnce({
        status: 200,
        data: { message: "success after retry" },
      } as AxiosResponse);

      const error = {
        response: {
          status: 403,
          statusText: "Forbidden",
        },
        config: {
          url: "/protected",
          headers: {},
        },
        message: "Request failed with status code 403",
      };

      const result = await interceptor.onRejected(error);

      expect(refreshTokenSpy).toHaveBeenCalled();
      expect(mockAxiosDefault).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "/protected",
          headers: expect.objectContaining({
            Authorization: "Bearer 1234567890",
          }),
        })
      );
      expect(result).toEqual(
        expect.objectContaining({
          status: 200,
          data: { message: "success after retry" },
        })
      );
    });

    it("should queue 403 requests when already refreshing", async () => {
      // Set refreshing state
      (authService as any).isRefreshing = true;

      const interceptor = authService.getAxiosResponseInterceptor();

      const error = {
        response: {
          status: 403,
          statusText: "Forbidden",
        },
        config: {
          url: "/protected",
          headers: {},
        },
        message: "Request failed with status code 403",
      };

      const resultPromise = interceptor.onRejected(error);

      // Check that the request is queued
      const queue = (authService as any).failedRequestsQueue;
      expect(queue.length).toBe(1);

      // The promise should be pending
      expect(resultPromise).toBeInstanceOf(Promise);
    });
  });

  describe("Token Refresh Flow", () => {
    it("should handle refresh token process", async () => {
      // Mock the refresh process
      jest.spyOn(global, "setTimeout").mockImplementation((callback: any) => {
        callback();
        return {} as any;
      });

      const processQueueSpy = jest
        .spyOn(authService as any, "processFailedQueue")
        .mockResolvedValue(undefined);

      await authService.refreshToken();

      expect((authService as any).isAuthenticated).toBe(true);
      expect(processQueueSpy).toHaveBeenCalled();
    });

    it("should not start multiple refresh processes", async () => {
      (authService as any).isRefreshing = true;

      const processQueueSpy = jest
        .spyOn(authService as any, "processFailedQueue")
        .mockResolvedValue(undefined);

      await authService.refreshToken();

      expect(processQueueSpy).not.toHaveBeenCalled();
    });
  });

  /**
   * MAIN TEST SCENARIO:
   * 1. Send request and get valid response
   * 2. Send request and get 403 - triggers refresh and queues request
   * 3. Queued request should be resolved after refresh
   */
  describe("Integration Test: Valid Request → 403 → Queued Retry", () => {
    it("should handle the complete flow: success → 403 → queue → retry → success", async () => {
      // Step 1: Setup interceptors
      const requestInterceptor = authService.getAxiosRequestInterceptor();
      const responseInterceptor = authService.getAxiosResponseInterceptor();

      // Step 2: First request - should succeed
      const successResponse: AxiosResponse = {
        status: 200,
        statusText: "OK",
        data: { id: 1, title: "First successful request" },
        headers: {},
        config: { url: "/posts/1", headers: {} } as InternalAxiosRequestConfig,
      };

      const firstResult = responseInterceptor.onFulfilled(successResponse);
      expect(firstResult).toBe(successResponse);
      expect(consoleLog).toHaveBeenCalledWith(
        expect.stringContaining("✅ Response received:"),
        expect.objectContaining({ status: 200 })
      );

      // Step 3: Second request gets 403 error
      const unauthorizedError = {
        response: {
          status: 403,
          statusText: "Forbidden",
        },
        config: {
          url: "/posts/2",
          headers: {},
        },
        message: "Request failed with status code 403",
      };

      // Use fake timers for precise timing control
      jest.useFakeTimers();

      // Mock successful retry after refresh
      mockAxiosDefault.mockResolvedValueOnce({
        status: 200,
        statusText: "OK",
        data: { id: 2, title: "Successful retry after 403" },
        headers: {},
        config: { url: "/posts/2", headers: {} },
      } as AxiosResponse);

      // Step 4: Handle the 403 error - should trigger refresh and retry
      const retryPromise = responseInterceptor.onRejected(unauthorizedError);

      // Advance timers to complete the refresh delay (500ms)
      jest.advanceTimersByTime(500);
      await Promise.resolve(); // Let pending promises resolve

      const retryResult = await retryPromise;

      // Verify the flow worked correctly
      expect(retryResult).toEqual(
        expect.objectContaining({
          status: 200,
          data: { id: 2, title: "Successful retry after 403" },
        })
      );

      // Advance any remaining timers and let promises resolve
      jest.advanceTimersByTime(1000);
      await Promise.resolve();

      // Verify refresh was triggered
      expect(consoleLog).toHaveBeenCalledWith(
        expect.stringContaining("🔄 403 detected, attempting token refresh...")
      );
      expect(consoleLog).toHaveBeenCalledWith(
        expect.stringContaining("✅ Token refreshed successfully")
      );

      // Verify auth state
      expect((authService as any).isAuthenticated).toBe(true);
      expect((authService as any).isRefreshing).toBe(false);

      // Clean up fake timers
      jest.useRealTimers();
    });

    it("should queue multiple concurrent 403 requests during refresh", async () => {
      // Start with a 403 that triggers refresh
      const error1 = {
        response: { status: 403, statusText: "Forbidden" },
        config: { url: "/request1", headers: {} },
        message: "Request failed with status code 403",
      };

      // Mock refresh to take some time
      const originalRefresh = authService.refreshToken;
      let refreshResolve: () => void;
      const refreshPromise = new Promise<void>((resolve) => {
        refreshResolve = resolve;
      });

      jest.spyOn(authService, "refreshToken").mockImplementation(() => {
        (authService as any).isRefreshing = true;
        return refreshPromise.then(async () => {
          (authService as any).isRefreshing = false;
          (authService as any).isAuthenticated = true;
          // Process the queue like the real implementation does
          await (authService as any).processFailedQueue();
        });
      });

      const responseInterceptor = authService.getAxiosResponseInterceptor();

      // First 403 triggers refresh
      const retry1Promise = responseInterceptor.onRejected(error1);

      // While refreshing, send more requests that get 403
      const error2 = {
        response: { status: 403, statusText: "Forbidden" },
        config: { url: "/request2", headers: {} },
        message: "Request failed with status code 403",
      };

      const error3 = {
        response: { status: 403, statusText: "Forbidden" },
        config: { url: "/request3", headers: {} },
        message: "Request failed with status code 403",
      };

      const retry2Promise = responseInterceptor.onRejected(error2);
      const retry3Promise = responseInterceptor.onRejected(error3);

      // Verify requests are queued
      const queue = (authService as any).failedRequestsQueue;
      expect(queue.length).toBe(2); // error2 and error3 should be queued

      // Mock successful responses for all retries (order may vary due to concurrency)
      mockAxiosDefault.mockResolvedValue({
        status: 200,
        data: { success: true },
      } as AxiosResponse);

      // Complete the refresh
      refreshResolve!();

      // Wait for all retries to complete
      const [result1, result2, result3] = await Promise.all([
        retry1Promise,
        retry2Promise,
        retry3Promise,
      ]);

      // All should succeed (don't check specific data since order may vary)
      expect(result1).toEqual(
        expect.objectContaining({ status: 200, data: { success: true } })
      );
      expect(result2).toEqual(
        expect.objectContaining({ status: 200, data: { success: true } })
      );
      expect(result3).toEqual(
        expect.objectContaining({ status: 200, data: { success: true } })
      );

      // Queue should be empty
      expect(queue.length).toBe(0);
    });
  });
});
