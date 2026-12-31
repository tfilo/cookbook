import { limitRequestBody } from '../request-body-limit.server';

// Nitro runs this middleware before it hands a request to TanStack Start.
export default limitRequestBody;
