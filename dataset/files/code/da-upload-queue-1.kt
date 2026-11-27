package com.loomhaul.driver.upload

import java.io.File

/** Proof of delivery photos waiting for a signal. */
class UploadQueue(private val sender: PhotoSender) {
    private val waiting = ArrayDeque<File>()

    fun add(photo: File) {
        waiting.addLast(photo)
    }

    fun flush() {
        while (waiting.isNotEmpty()) {
            sender.send(waiting.first().readBytes())
            waiting.removeFirst()
        }
    }
}
