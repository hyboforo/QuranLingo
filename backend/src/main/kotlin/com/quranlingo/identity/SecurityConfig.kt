package com.quranlingo.identity

import com.fasterxml.jackson.databind.ObjectMapper
import com.nimbusds.jose.jwk.source.ImmutableSecret
import jakarta.servlet.http.HttpServletResponse
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ProblemDetail
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.crypto.factory.PasswordEncoderFactories
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.oauth2.jose.jws.MacAlgorithm
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter
import org.springframework.security.web.SecurityFilterChain
import org.springframework.web.cors.CorsConfiguration
import org.springframework.web.cors.UrlBasedCorsConfigurationSource
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter
import java.time.Clock
import java.time.Duration
import javax.crypto.spec.SecretKeySpec

@ConfigurationProperties(prefix = "quranlingo.security")
data class SecurityProperties(
    val jwtSecret: String,
    val accessTokenTtl: Duration = Duration.ofMinutes(15),
    val refreshTokenTtl: Duration = Duration.ofDays(30),
    val maxFailedLogins: Int = 5,
    val lockoutDuration: Duration = Duration.ofMinutes(15),
    /** Web origins allowed to call the API from a browser (the Expo web build). Phones don't need CORS. */
    val corsOrigins: List<String> = emptyList(),
) {
    init {
        require(jwtSecret.toByteArray().size >= 32) { "quranlingo.security.jwt-secret must be at least 32 bytes" }
    }
}

@Configuration
@EnableMethodSecurity
class SecurityConfig(private val properties: SecurityProperties, private val objectMapper: ObjectMapper) {
    private val key get() = SecretKeySpec(properties.jwtSecret.toByteArray(), "HmacSHA256")

    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** bcrypt, behind Spring's delegating encoder so a future algorithm change doesn't strand existing hashes. */
    @Bean
    fun passwordEncoder(): PasswordEncoder = PasswordEncoderFactories.createDelegatingPasswordEncoder()

    @Bean
    fun jwtEncoder(): JwtEncoder = NimbusJwtEncoder(ImmutableSecret(key))

    @Bean
    fun jwtDecoder(): JwtDecoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build().apply {
        setJwtValidator(JwtValidators.createDefaultWithIssuer(TokenService.ISSUER))
    }

    private fun corsSource() = UrlBasedCorsConfigurationSource().apply {
        registerCorsConfiguration("/api/**", CorsConfiguration().apply {
            allowedOriginPatterns = properties.corsOrigins
            allowedMethods = listOf("GET", "POST", "PATCH", "DELETE", "OPTIONS")
            allowedHeaders = listOf("Authorization", "Content-Type", "Accept")
            maxAge = 3600
        })
    }

    @Bean
    fun securityFilterChain(http: HttpSecurity): SecurityFilterChain {
        val roles = JwtAuthenticationConverter().apply {
            setJwtGrantedAuthoritiesConverter { jwt -> listOf(SimpleGrantedAuthority("ROLE_" + (jwt.getClaimAsString("role") ?: "LEARNER"))) }
        }
        http
            // Bearer tokens only, no cookies: there is no ambient credential for a forged request to ride on.
            .csrf { it.disable() }
            .cors { it.configurationSource(corsSource()) }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .headers { h ->
                h.referrerPolicy { it.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER) }
                h.contentSecurityPolicy { it.policyDirectives("default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'") }
            }
            .authorizeHttpRequests {
                it.requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/login", "/api/auth/refresh", "/api/auth/logout",
                    "/api/auth/forgot-password", "/api/auth/reset-password").permitAll()
                it.requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                it.requestMatchers("/v3/api-docs", "/v3/api-docs/**", "/swagger-ui.html", "/swagger-ui/**").permitAll()
                // Clips are public files named by their hash: the lesson that points at one is what needs signing in.
                it.requestMatchers(HttpMethod.GET, "/media/audio/**").permitAll()
                it.requestMatchers("/api/admin/**").hasRole("ADMIN")
                it.requestMatchers("/api/review/**").hasAnyRole("ADMIN", "REVIEWER")
                it.requestMatchers("/api/**").authenticated()
                it.anyRequest().denyAll()
            }
            .oauth2ResourceServer { rs ->
                rs.jwt { it.jwtAuthenticationConverter(roles) }
                rs.authenticationEntryPoint { _, response, _ -> writeProblem(response, HttpStatus.UNAUTHORIZED, "unauthorized", "Your session has ended. Please sign in again.") }
                rs.accessDeniedHandler { _, response, _ -> writeProblem(response, HttpStatus.FORBIDDEN, "forbidden", "You don't have permission to do that.") }
            }
            .exceptionHandling {
                it.authenticationEntryPoint { _, response, _ -> writeProblem(response, HttpStatus.UNAUTHORIZED, "unauthorized", "You need to sign in.") }
            }
        return http.build()
    }

    private fun writeProblem(response: HttpServletResponse, status: HttpStatus, code: String, message: String) {
        response.status = status.value()
        response.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
        objectMapper.writeValue(response.outputStream, ProblemDetail.forStatusAndDetail(status, message).apply { setProperty("code", code) })
    }
}
