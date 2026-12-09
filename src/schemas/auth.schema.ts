import {z} from "zod";

export const registerSchema = z.object({
   body: z.object({
    name: z.string().trim().min(2).max(60),
    phone: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"),
    password: z.string().min(8).max(72),
    role:    z.enum(["USER", "MERCHANT",  "ADMIN" ]).optional()
    })
});

export const loginSchema = z.object({
    body: z.object({
        phone: z.string().regex(/^[6-9]\d{9}$/),
        password: z.string().min(1).max(72),
    })
});

//schema for refresh token 
export const refreshSchema = z.object({body:z.object({ refreshToken: z.string().min(1) })});

//schema for 6 digit PIN
export const setPinSchema = z.object({body: z.object({ pin: z.string().regex(/^\d{6}$/, "PIN must be 6 digits") })});


//compile time checking
export type registerInput = z.infer<typeof registerSchema>["body"];
export type loginInput = z.infer<typeof loginSchema>["body"]
export type  refreshTokenInput= z.infer<typeof refreshSchema>["body"]
export type setPinInput = z.infer<typeof setPinSchema>["body"]
