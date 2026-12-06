package com.quranlingo.identity

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.mail.SimpleMailMessage
import org.springframework.mail.javamail.JavaMailSender

/** Sends the few emails QuranLingo sends: today, only password-reset codes. */
fun interface Mailer {
    fun send(to: String, subject: String, body: String)
}

@Configuration
class MailerConfig {
    /** Real email, once SMTP is configured: spring.mail.host set to something (application.yml leaves it empty). */
    @Bean
    @ConditionalOnExpression("!'\${spring.mail.host:}'.isBlank()")
    fun smtpMailer(sender: JavaMailSender, @Value("\${quranlingo.mail.from}") from: String): Mailer = Mailer { to, subject, body ->
        sender.send(SimpleMailMessage().apply { setFrom(from); setTo(to); setSubject(subject); text = body })
    }

    /**
     * No SMTP: the message goes to the log, so a reset can still be tested locally. Production must set SMTP_HOST, or
     * reset codes only reach the server log.
     */
    @Bean
    @ConditionalOnMissingBean(Mailer::class)
    fun logMailer(): Mailer {
        val log = LoggerFactory.getLogger("com.quranlingo.mail")
        return Mailer { to, subject, body -> log.info("Email (no SMTP configured) to {}: {}\n{}", to, subject, body) }
    }
}
