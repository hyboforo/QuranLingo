package com.quranlingo

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.ConfigurationPropertiesScan
import org.springframework.boot.runApplication

@SpringBootApplication
@ConfigurationPropertiesScan
class QuranLingoApplication

fun main(args: Array<String>) {
    runApplication<QuranLingoApplication>(*args)
}
