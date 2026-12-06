package com.quranlingo.identity

import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class RegisterRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:NotBlank @field:Size(max = 128) val password: String,
    @field:NotBlank @field:Size(max = 60) val displayName: String,
    /** The phone's IANA time zone, so days (and streaks) are the learner's own. */
    @field:Size(max = 64) val timeZone: String? = null,
)

data class LoginRequest(@field:NotBlank val email: String, @field:NotBlank val password: String)
data class RefreshRequest(@field:NotBlank val refreshToken: String)
data class ForgotPasswordRequest(@field:NotBlank @field:Email val email: String)
data class ResetPasswordRequest(
    @field:NotBlank @field:Email val email: String,
    @field:Pattern(regexp = "\\s*\\d{6}\\s*", message = "must be the 6-digit code from the email") val code: String,
    @field:NotBlank val newPassword: String,
)

@Tag(name = "Authentication")
@RestController
@RequestMapping("/api/auth")
class AuthController(private val auth: AuthService, private val tokens: TokenService) {

    @Operation(summary = "Create an account and sign in")
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    fun register(@Valid @RequestBody r: RegisterRequest, request: HttpServletRequest) =
        auth.register(r.email, r.password, r.displayName, r.timeZone, request.remoteAddr)

    @Operation(summary = "Sign in with email and password")
    @PostMapping("/login")
    fun login(@Valid @RequestBody r: LoginRequest, request: HttpServletRequest) = auth.login(r.email, r.password, request.remoteAddr)

    @Operation(summary = "Swap a refresh token for a new session (the old refresh token stops working)")
    @PostMapping("/refresh")
    fun refresh(@Valid @RequestBody r: RefreshRequest) = tokens.rotate(r.refreshToken)

    @Operation(summary = "Sign out this device")
    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun logout(@Valid @RequestBody r: RefreshRequest) = tokens.revoke(r.refreshToken)

    @Operation(summary = "Email a 6-digit code to reset the password. Answers the same whether or not the email has an account.")
    @PostMapping("/forgot-password")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun forgotPassword(@Valid @RequestBody r: ForgotPasswordRequest, request: HttpServletRequest) = auth.forgotPassword(r.email, request.remoteAddr)

    @Operation(summary = "Set a new password with the emailed code, sign out every other device, and sign in")
    @PostMapping("/reset-password")
    fun resetPassword(@Valid @RequestBody r: ResetPasswordRequest, request: HttpServletRequest) =
        auth.resetPassword(r.email, r.code, r.newPassword, request.remoteAddr)
}
