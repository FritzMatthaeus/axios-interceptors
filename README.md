# Axios Authentication Interceptors

A robust TypeScript implementation of automatic token refresh and authentication handling for axios HTTP requests using interceptors.

## Overview

This project demonstrates how to implement seamless authentication management in axios using request and response interceptors. The solution automatically handles token expiration, queues failed requests during token refresh, and retries them once a new token is obtained.

## Features

- **Automatic Token Refresh**: Detects 403 (Unauthorized) responses and automatically refreshes tokens
- **Request Queueing**: Queues failed requests during token refresh to prevent data loss
- **Singleton Pattern**: Ensures consistent authentication state across the application
- **Retry Logic**: Automatically retries failed requests with fresh tokens
- **Comprehensive Logging**: Detailed console logging for debugging and monitoring
- **Type Safety**: Full TypeScript support with proper type definitions

## How It Works

### AuthService Class

The core `AuthService` class is implemented as a singleton that manages:

- **Token Storage**: Maintains authentication tokens and state
- **Refresh Logic**: Handles token refresh when authentication fails
- **Request Queue**: Stores failed requests during refresh operations
- **Interceptor Configuration**: Provides pre-configured axios interceptors

### Request Flow

1. **Outgoing Request**: Automatically adds authentication headers to every request
2. **Success Response**: Logs successful responses and returns data
3. **403 Error**: Triggers automatic token refresh process
4. **Queue Management**: Queues concurrent failed requests during refresh
5. **Retry Operation**: Retries all queued requests with fresh tokens

### Key Components

#### Request Interceptor

- Adds `Authorization` headers to outgoing requests
- Validates authentication state before sending
- Logs request details for monitoring

#### Response Interceptor

- Handles successful responses with detailed logging
- Detects 403 errors and initiates token refresh
- Manages request queueing during refresh operations
- Retries failed requests with updated tokens

#### Token Refresh Logic

- Prevents concurrent refresh operations
- Simulates realistic token refresh with configurable delay
- Processes queued requests after successful refresh
- Handles refresh failures gracefully

## Usage Example

```typescript
import { AuthService } from "./src/index";

// Get the singleton instance
const authService = AuthService.getInstance();

// Create axios instance with auth interceptors
const axiosInstance = createAxiosInstance(
  "https://api.example.com",
  () => authService.getAuthHeaders(),
  authService.getAxiosRequestInterceptor(),
  authService.getAxiosResponseInterceptor()
);

// Make authenticated requests
const response = await axiosInstance.get("/protected-data");
```
