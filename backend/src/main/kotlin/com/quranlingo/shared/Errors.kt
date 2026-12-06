package com.quranlingo.shared

import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException
import org.springframework.web.servlet.resource.NoResourceFoundException

/**
 * A refusal the learner can act on: a status, a stable [code] the app can branch on ("wrong_password"), and a
 * message written to be shown as it is.
 */
class ApiException(val status: HttpStatus, val code: String, override val message: String) : RuntimeException(message) {
    companion object {
        fun badRequest(code: String, message: String) = ApiException(HttpStatus.BAD_REQUEST, code, message)
        fun unauthorized(code: String, message: String) = ApiException(HttpStatus.UNAUTHORIZED, code, message)
        fun forbidden(code: String, message: String) = ApiException(HttpStatus.FORBIDDEN, code, message)
        fun notFound(what: String) = ApiException(HttpStatus.NOT_FOUND, "not_found", "$what not found.")
        fun conflict(code: String, message: String) = ApiException(HttpStatus.CONFLICT, code, message)
        fun tooManyRequests() = ApiException(HttpStatus.TOO_MANY_REQUESTS, "too_many_requests", "Too many tries. Please wait a few minutes and try again.")
    }
}

/** Every error leaves as RFC 7807 problem JSON with a `code`, and never with a stack trace or a SQL message. */
@RestControllerAdvice
class ErrorHandler {
    private val log = LoggerFactory.getLogger(javaClass)

    @ExceptionHandler(ApiException::class)
    fun api(e: ApiException) = problem(e.status, e.code, e.message)

    @ExceptionHandler(MethodArgumentNotValidException::class)
    fun invalid(e: MethodArgumentNotValidException): ProblemDetail {
        val fields = e.bindingResult.fieldErrors.associate { it.field to (it.defaultMessage ?: "is not valid") }
        return problem(HttpStatus.BAD_REQUEST, "invalid", fields.entries.firstOrNull()?.let { "${it.key} ${it.value}." } ?: "Check the details and try again.")
            .apply { setProperty("fields", fields) }
    }

    @ExceptionHandler(HttpMessageNotReadableException::class, MethodArgumentTypeMismatchException::class)
    fun unreadable(e: Exception) = problem(HttpStatus.BAD_REQUEST, "invalid", "The request couldn't be read.")

    @ExceptionHandler(NoResourceFoundException::class)
    fun noResource(e: NoResourceFoundException) = problem(HttpStatus.NOT_FOUND, "not_found", "Not found.")

    @ExceptionHandler(Exception::class)
    fun unexpected(e: Exception): ProblemDetail {
        log.error("Unhandled error", e)
        return problem(HttpStatus.INTERNAL_SERVER_ERROR, "server_error", "Something went wrong on our side. Please try again.")
    }

    private fun problem(status: HttpStatus, code: String, message: String) =
        ProblemDetail.forStatusAndDetail(status, message).apply { setProperty("code", code) }
}
