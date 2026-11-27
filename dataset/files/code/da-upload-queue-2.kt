package com.loomhaul.driver.upload

import java.io.File

/** Proof of delivery photos waiting for a signal, kept in app storage until they are sent. */
class UploadQueue(private val sender: PhotoSender, private val storage: File) {
    private val waiting = ArrayDeque<File>()

    fun add(photo: File) {
        // The cache folder can be cleaned by the system before the signal returns.
        waiting.addLast(photo.copyTo(File(storage, photo.name), overwrite = true))
    }

    fun flush() {
        while (waiting.isNotEmpty()) {
            sender.send(waiting.first().readBytes())
            waiting.removeFirst().delete()
        }
    }
}
